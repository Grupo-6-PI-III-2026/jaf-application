package com.jaf.application.service;

import com.jaf.application.dto.PresencaPessoaDto;
import com.jaf.application.dto.PresencaPessoaRegistrosRequest;
import com.jaf.application.enums.Permissao;
import com.jaf.application.enums.TipoDiaEspecial;
import com.jaf.application.enums.TipoDiaPessoa;
import com.jaf.application.enums.TipoRegistroDia;
import com.jaf.application.exceptions.BadRequest;
import com.jaf.application.exceptions.Conflict;
import com.jaf.application.exceptions.Forbidden;
import com.jaf.application.exceptions.NotFoundException;
import com.jaf.application.model.AlocacaoObra;
import com.jaf.application.model.DiaEspecial;
import com.jaf.application.model.Funcionario;
import com.jaf.application.model.Obra;
import com.jaf.application.model.Presenca;
import com.jaf.application.repository.AlocacaoObraRepository;
import com.jaf.application.repository.DiaEspecialRepository;
import com.jaf.application.repository.FuncionarioRepository;
import com.jaf.application.repository.ObraRepository;
import com.jaf.application.repository.PresencaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Controle de presença por pessoa, como a planilha de ponto: para cada dia, o local de trabalho
 * (uma obra), atestado ou folga. Um local por dia: lançar um dia substitui o que havia nele.
 */
@Service
@Transactional
public class PresencaPessoaService {
    private static final DateTimeFormatter DATA_BR = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final PresencaRepository presencas;
    private final DiaEspecialRepository diasEspeciais;
    private final AlocacaoObraRepository alocacoes;
    private final FuncionarioRepository funcionarios;
    private final ObraRepository obras;
    private final AcessoObraService acesso;

    public PresencaPessoaService(PresencaRepository presencas, DiaEspecialRepository diasEspeciais,
                                 AlocacaoObraRepository alocacoes, FuncionarioRepository funcionarios,
                                 ObraRepository obras, AcessoObraService acesso) {
        this.presencas = presencas;
        this.diasEspeciais = diasEspeciais;
        this.alocacoes = alocacoes;
        this.funcionarios = funcionarios;
        this.obras = obras;
        this.acesso = acesso;
    }

    /** Pessoas ativas com alocação em alguma obra que quem consulta gerencia (ADMIN: todas). */
    @Transactional(readOnly = true)
    public List<PresencaPessoaDto.PessoaDisponivel> listarPessoas() {
        Set<Long> obrasDoUsuario = obrasDoUsuario();
        List<AlocacaoObra> doEscopo = obrasDoUsuario == null
                ? alocacoes.findAtivosComFuncionario()
                : obrasDoUsuario.isEmpty() ? List.of() : alocacoes.findAtivosComFuncionarioPorObras(obrasDoUsuario);

        Map<Long, AlocacaoObra> maisRecente = new LinkedHashMap<>();
        for (AlocacaoObra alocacao : doEscopo) {
            maisRecente.merge(alocacao.getFuncionario().getId(), alocacao,
                    (a, b) -> ordemDeInicio().compare(a, b) >= 0 ? a : b);
        }
        return maisRecente.values().stream()
                .map(a -> new PresencaPessoaDto.PessoaDisponivel(a.getFuncionario().getId(), a.getFuncionario().getNome(),
                        a.getCargo() == null ? cargoGlobal(a.getFuncionario()) : a.getCargo().name()))
                .sorted(Comparator.comparing(PresencaPessoaDto.PessoaDisponivel::nome,
                        Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .toList();
    }

    @Transactional(readOnly = true)
    public PresencaPessoaDto resumir(Long funcionarioId, LocalDate from, LocalDate to) {
        validarPeriodo(from, to);
        Funcionario pessoa = funcionarios.findById(funcionarioId)
                .orElseThrow(() -> new NotFoundException("Funcionário não encontrado."));
        List<AlocacaoObra> todasAlocacoes = alocacoes.findByFuncionarioId(funcionarioId);
        Set<Long> obrasDoUsuario = obrasDoUsuario();
        exigirPessoa(obrasDoUsuario, todasAlocacoes);

        LocalDate hoje = LocalDate.now();
        Map<LocalDate, List<Presenca>> presencasPorDia = presencas.findByFuncionarioIdAndDataBetween(funcionarioId, from, to)
                .stream().collect(Collectors.groupingBy(Presenca::getData));
        Map<LocalDate, DiaEspecial> especiaisPorDia = diasEspeciais.findByFuncionarioIdAndDataBetween(funcionarioId, from, to)
                .stream().collect(Collectors.toMap(DiaEspecial::getData, d -> d, (a, b) -> a));

        List<PresencaPessoaDto.Dia> dias = from.datesUntil(to.plusDays(1)).map(data -> {
            List<Presenca> doDia = presencasPorDia.getOrDefault(data, List.of());
            Presenca trabalho = doDia.stream().filter(p -> Boolean.TRUE.equals(p.getPresente()))
                    .min(Comparator.comparing(Presenca::getId)).orElse(null);
            if (trabalho != null) return diaDeObra(data, TipoDiaPessoa.TRABALHO, trabalho, obrasDoUsuario, 1);
            DiaEspecial especial = especiaisPorDia.get(data);
            if (especial != null) {
                boolean atestado = especial.getTipo() == TipoDiaEspecial.ATESTADO;
                return new PresencaPessoaDto.Dia(data, atestado ? TipoDiaPessoa.ATESTADO : TipoDiaPessoa.FOLGA,
                        null, null, true, atestado ? 1 : 0);
            }
            Presenca falta = doDia.stream().min(Comparator.comparing(Presenca::getId)).orElse(null);
            if (falta != null) return diaDeObra(data, TipoDiaPessoa.FALTA, falta, obrasDoUsuario, 0);
            return new PresencaPessoaDto.Dia(data, tipoSemRegistro(data, todasAlocacoes, hoje), null, null, true, 0);
        }).toList();

        List<PresencaPessoaDto.ObraAlocada> obrasSelecionaveis = todasAlocacoes.stream()
                .filter(a -> obrasDoUsuario == null || obrasDoUsuario.contains(a.getObra().getId()))
                .filter(a -> sobrepoe(a, from, to))
                .sorted(Comparator.comparing((AlocacaoObra a) -> a.getObra().getTitulo(), String.CASE_INSENSITIVE_ORDER))
                .map(a -> new PresencaPessoaDto.ObraAlocada(a.getObra().getId(), a.getObra().getTitulo(),
                        a.getDtInicio(), a.getDtFim()))
                .toList();

        String cargo = todasAlocacoes.stream().filter(a -> a.getCargo() != null).max(ordemDeInicio())
                .map(a -> a.getCargo().name()).orElse(cargoGlobal(pessoa));
        return new PresencaPessoaDto(from, to, hoje,
                new PresencaPessoaDto.Pessoa(pessoa.getId(), pessoa.getNome(), cargo),
                obrasSelecionaveis, dias, totalizar(dias));
    }

    /**
     * Grava onde a pessoa esteve em cada dia informado. Qualquer erro desfaz tudo (transação única).
     * Dia vazio exige REGISTRAR_PRESENCA; trocar o que havia exige EDITAR_PRESENCA; limpar exige DELETAR_PRESENCA.
     */
    public void registrar(Long funcionarioId, PresencaPessoaRegistrosRequest request) {
        Funcionario pessoa = funcionarios.findById(funcionarioId)
                .orElseThrow(() -> new NotFoundException("Funcionário não encontrado."));
        List<AlocacaoObra> todasAlocacoes = alocacoes.findByFuncionarioId(funcionarioId);
        Set<Long> obrasDoUsuario = obrasDoUsuario();
        exigirPessoa(obrasDoUsuario, todasAlocacoes);

        List<PresencaPessoaRegistrosRequest.Item> itens = request.registros();
        LocalDate hoje = LocalDate.now();
        if (itens.stream().anyMatch(item -> item.data().isAfter(hoje)))
            throw new BadRequest("Não é possível registrar presença em data futura.");
        if (itens.stream().map(PresencaPessoaRegistrosRequest.Item::data).distinct().count() != itens.size())
            throw new BadRequest("Cada dia deve aparecer uma única vez.");

        LocalDate inicio = itens.stream().map(PresencaPessoaRegistrosRequest.Item::data).min(Comparator.naturalOrder()).orElseThrow();
        LocalDate fim = itens.stream().map(PresencaPessoaRegistrosRequest.Item::data).max(Comparator.naturalOrder()).orElseThrow();
        Map<LocalDate, List<Presenca>> presencasPorDia = presencas.findByFuncionarioIdAndDataBetween(funcionarioId, inicio, fim)
                .stream().collect(Collectors.groupingBy(Presenca::getData));
        Map<LocalDate, DiaEspecial> especiaisPorDia = diasEspeciais.findByFuncionarioIdAndDataBetween(funcionarioId, inicio, fim)
                .stream().collect(Collectors.toMap(DiaEspecial::getData, d -> d, (a, b) -> a));
        boolean podeRegistrar = acesso.possuiPermissao(Permissao.REGISTRAR_PRESENCA);
        boolean podeEditar = acesso.possuiPermissao(Permissao.EDITAR_PRESENCA);
        boolean podeDeletar = acesso.possuiPermissao(Permissao.DELETAR_PRESENCA);
        Long autorId = acesso.atual().getId();

        for (PresencaPessoaRegistrosRequest.Item item : itens) {
            LocalDate data = item.data();
            List<Presenca> doDia = new ArrayList<>(presencasPorDia.getOrDefault(data, List.of()));
            DiaEspecial especial = especiaisPorDia.get(data);
            boolean temRegistro = !doDia.isEmpty() || especial != null;

            if (item.tipo() == TipoRegistroDia.LIMPAR) {
                if (!temRegistro) continue;
                if (!podeDeletar) throw new Forbidden("Você não tem permissão para apagar uma presença registrada.");
                removerPresencas(doDia, obrasDoUsuario, null);
                if (especial != null) diasEspeciais.delete(especial);
                continue;
            }

            if (item.tipo() == TipoRegistroDia.TRABALHO) {
                Obra obra = obraDoTrabalho(item, data, todasAlocacoes, obrasDoUsuario, pessoa);
                Presenca nestaObra = doDia.stream().filter(p -> p.getObra().getId().equals(obra.getId())).findFirst().orElse(null);
                boolean jaEstaAssim = nestaObra != null && Boolean.TRUE.equals(nestaObra.getPresente())
                        && doDia.size() == 1 && especial == null;
                if (jaEstaAssim) continue;
                exigirPermissaoDeGravar(temRegistro, podeRegistrar, podeEditar);
                removerPresencas(doDia, obrasDoUsuario, nestaObra);
                if (especial != null) diasEspeciais.delete(especial);
                Presenca presenca = nestaObra != null ? nestaObra : novaPresenca(pessoa, obra, data);
                presenca.setPresente(true);
                presencas.save(presenca);
                continue;
            }

            TipoDiaEspecial tipo = item.tipo() == TipoRegistroDia.ATESTADO ? TipoDiaEspecial.ATESTADO : TipoDiaEspecial.FOLGA;
            if (especial != null && especial.getTipo() == tipo && doDia.isEmpty()) continue;
            exigirPermissaoDeGravar(temRegistro, podeRegistrar, podeEditar);
            removerPresencas(doDia, obrasDoUsuario, null);
            if (especial == null) {
                especial = new DiaEspecial();
                especial.setFuncionario(pessoa);
                especial.setData(data);
                especial.setCriadoPor(autorId);
            }
            especial.setTipo(tipo);
            diasEspeciais.save(especial);
        }
        AuditLog.registrar("PRESENCA_POR_PESSOA", "Funcionario", funcionarioId, null,
                itens.size() + " dia(s) entre " + inicio + " e " + fim);
    }

    private Obra obraDoTrabalho(PresencaPessoaRegistrosRequest.Item item, LocalDate data, List<AlocacaoObra> todasAlocacoes,
                                Set<Long> obrasDoUsuario, Funcionario pessoa) {
        if (item.obraId() == null) throw new BadRequest("Informe a obra de " + data.format(DATA_BR) + ".");
        if (obrasDoUsuario != null && !obrasDoUsuario.contains(item.obraId()))
            throw new Forbidden("Usuário não possui acesso a esta obra.");
        Obra obra = obras.findById(item.obraId()).orElseThrow(() -> new NotFoundException("Obra não encontrada."));
        boolean alocada = todasAlocacoes.stream().anyMatch(a -> a.getObra().getId().equals(obra.getId())
                && (a.getDtInicio() == null || !data.isBefore(a.getDtInicio()))
                && (a.getDtFim() == null || !data.isAfter(a.getDtFim())));
        if (!alocada) {
            throw new Conflict(pessoa.getNome() + " não está alocado em " + obra.getTitulo() + " em "
                    + data.format(DATA_BR) + ". Aloque a pessoa na obra antes de lançar o dia.");
        }
        return obra;
    }

    private void exigirPermissaoDeGravar(boolean temRegistro, boolean podeRegistrar, boolean podeEditar) {
        if (!temRegistro && !podeRegistrar) throw new Forbidden("Você não tem permissão para registrar presença.");
        if (temRegistro && !podeEditar) throw new Forbidden("Você não tem permissão para alterar uma presença já registrada.");
    }

    /** Apaga os registros de obra do dia (menos {@code manter}); só de obras que quem grava gerencia. */
    private void removerPresencas(List<Presenca> doDia, Set<Long> obrasDoUsuario, Presenca manter) {
        for (Presenca presenca : doDia) {
            if (presenca == manter) continue;
            if (obrasDoUsuario != null && !obrasDoUsuario.contains(presenca.getObra().getId()))
                throw new Forbidden("O dia " + presenca.getData().format(DATA_BR)
                        + " tem registro em uma obra que você não gerencia.");
            presencas.delete(presenca);
        }
    }

    private Presenca novaPresenca(Funcionario pessoa, Obra obra, LocalDate data) {
        Presenca presenca = new Presenca();
        presenca.setFuncionario(pessoa);
        presenca.setObra(obra);
        presenca.setData(data);
        return presenca;
    }

    private PresencaPessoaDto.Dia diaDeObra(LocalDate data, TipoDiaPessoa tipo, Presenca presenca,
                                            Set<Long> obrasDoUsuario, int diaria) {
        Obra obra = presenca.getObra();
        boolean editavel = obrasDoUsuario == null || obrasDoUsuario.contains(obra.getId());
        return new PresencaPessoaDto.Dia(data, tipo, obra.getId(), obra.getTitulo(), editavel, diaria);
    }

    private TipoDiaPessoa tipoSemRegistro(LocalDate data, List<AlocacaoObra> todas, LocalDate hoje) {
        boolean alocado = todas.stream().anyMatch(a -> (a.getDtInicio() == null || !data.isBefore(a.getDtInicio()))
                && (a.getDtFim() == null || !data.isAfter(a.getDtFim())));
        if (!alocado) return TipoDiaPessoa.NAO_ALOCADO;
        if (data.isAfter(hoje)) return TipoDiaPessoa.FUTURO;
        if (data.getDayOfWeek() == DayOfWeek.SATURDAY || data.getDayOfWeek() == DayOfWeek.SUNDAY)
            return TipoDiaPessoa.FIM_DE_SEMANA;
        return TipoDiaPessoa.PENDENTE;
    }

    private PresencaPessoaDto.Resumo totalizar(List<PresencaPessoaDto.Dia> dias) {
        int diarias = 0, atestados = 0, folgas = 0, faltas = 0, pendentes = 0;
        Map<Long, int[]> porObra = new LinkedHashMap<>();
        Map<Long, String> titulos = new HashMap<>();
        for (PresencaPessoaDto.Dia dia : dias) {
            diarias += dia.diaria();
            switch (dia.tipo()) {
                case ATESTADO -> atestados++;
                case FOLGA -> folgas++;
                case FALTA -> faltas++;
                case PENDENTE -> pendentes++;
                case TRABALHO -> {
                    porObra.computeIfAbsent(dia.obraId(), id -> new int[1])[0]++;
                    titulos.put(dia.obraId(), dia.obraTitulo());
                }
                default -> {
                }
            }
        }
        List<PresencaPessoaDto.PorObra> resumoPorObra = porObra.entrySet().stream()
                .map(e -> new PresencaPessoaDto.PorObra(e.getKey(), titulos.get(e.getKey()), e.getValue()[0]))
                .sorted(Comparator.comparing(PresencaPessoaDto.PorObra::obraTitulo, String.CASE_INSENSITIVE_ORDER))
                .toList();
        return new PresencaPessoaDto.Resumo(diarias, atestados, folgas, faltas, pendentes, resumoPorObra);
    }

    /** Obras que quem consulta gerencia hoje; {@code null} significa todas (ADMIN). */
    private Set<Long> obrasDoUsuario() {
        if (acesso.isAdmin()) return null;
        LocalDate hoje = LocalDate.now();
        return alocacoes.findByFuncionarioId(acesso.atual().getId()).stream()
                .filter(a -> (a.getDtInicio() == null || !a.getDtInicio().isAfter(hoje))
                        && (a.getDtFim() == null || !a.getDtFim().isBefore(hoje)))
                .map(a -> a.getObra().getId())
                .collect(Collectors.toCollection(HashSet::new));
    }

    /** Quem não é ADMIN só vê pessoas alocadas em alguma obra que gerencia. */
    private void exigirPessoa(Set<Long> obrasDoUsuario, List<AlocacaoObra> alocacoesDaPessoa) {
        if (obrasDoUsuario == null) return;
        if (alocacoesDaPessoa.stream().noneMatch(a -> obrasDoUsuario.contains(a.getObra().getId())))
            throw new Forbidden("Usuário não possui acesso a esta pessoa.");
    }

    private void validarPeriodo(LocalDate from, LocalDate to) {
        if (from == null || to == null) throw new BadRequest("Informe as datas inicial e final do período.");
        if (to.isBefore(from)) throw new BadRequest("A data final deve ser maior ou igual à data inicial.");
        if (ChronoUnit.DAYS.between(from, to) + 1 > PresencaService.MAX_DIAS_RESUMO)
            throw new BadRequest("O período pode ter no máximo " + PresencaService.MAX_DIAS_RESUMO + " dias.");
    }

    private boolean sobrepoe(AlocacaoObra alocacao, LocalDate from, LocalDate to) {
        return (alocacao.getDtInicio() == null || !alocacao.getDtInicio().isAfter(to))
                && (alocacao.getDtFim() == null || !alocacao.getDtFim().isBefore(from));
    }

    private Comparator<AlocacaoObra> ordemDeInicio() {
        return Comparator.comparing(AlocacaoObra::getDtInicio, Comparator.nullsFirst(Comparator.naturalOrder()));
    }

    private String cargoGlobal(Funcionario funcionario) {
        return funcionario.getCargoGlobal() != null ? funcionario.getCargoGlobal().name() : "";
    }
}
