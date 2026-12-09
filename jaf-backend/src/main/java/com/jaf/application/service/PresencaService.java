package com.jaf.application.service;

import com.jaf.application.dto.PresencaDiaRequest;
import com.jaf.application.dto.PresencaDto;
import com.jaf.application.dto.PresencaListarDto;
import com.jaf.application.dto.PresencaRegistrosRequest;
import com.jaf.application.dto.PresencaResponseDto;
import com.jaf.application.dto.PresencaResumoDto;
import com.jaf.application.enums.Permissao;
import com.jaf.application.enums.StatusPresencaDia;
import com.jaf.application.exceptions.BadRequest;
import com.jaf.application.exceptions.Conflict;
import com.jaf.application.exceptions.Forbidden;
import com.jaf.application.exceptions.NotFoundException;
import com.jaf.application.model.AlocacaoObra;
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
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
@Transactional
public class PresencaService {
    private static final DateTimeFormatter DATA_BR = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    /** Cerca de três meses: o quadro tem uma coluna por dia. */
    static final int MAX_DIAS_RESUMO = 93;

    private final PresencaRepository presencaRepository;
    private final FuncionarioRepository funcionarioRepository;
    private final ObraRepository obraRepository;
    private final AlocacaoObraRepository alocacaoObraRepository;
    private final AcessoObraService acesso;
    private final DiaEspecialRepository diasEspeciais;

    public PresencaService(
            PresencaRepository presencaRepository,
            FuncionarioRepository funcionarioRepository,
            ObraRepository obraRepository,
            AlocacaoObraRepository alocacaoObraRepository,
            AcessoObraService acesso,
            DiaEspecialRepository diasEspeciais) {
        this.presencaRepository = presencaRepository;
        this.funcionarioRepository = funcionarioRepository;
        this.obraRepository = obraRepository;
        this.alocacaoObraRepository = alocacaoObraRepository;
        this.acesso = acesso;
        this.diasEspeciais = diasEspeciais;
    }

    public PresencaResponseDto criar(PresencaDto dto) {
        acesso.exigirObra(dto.getObraId());
        validarManual(dto);
        var funcionario = funcionarioRepository.findById(dto.getFuncionarioId())
                .orElseThrow(() -> new NotFoundException("Funcionario não encontrado."));
        
        var obra = obraRepository.findById(dto.getObraId())
                .orElseThrow(() -> new NotFoundException("Obra não encontrada."));

        // Verificar se funcionário está alocado na obra
        List<AlocacaoObra> alocacoes = alocacaoObraRepository.findByFuncionarioIdAndObraId(
                dto.getFuncionarioId(), dto.getObraId());
        
        if (alocacoes.isEmpty()) {
            throw new Conflict("Funcionario não está alocado nesta obra.");
        }

        // Verificar se já existe presença para este funcionário nesta obra nesta data
        if (presencaRepository.existsByFuncionarioIdAndObraIdAndData(
                dto.getFuncionarioId(), dto.getObraId(), dto.getData())) {
            throw new Conflict("Já existe registro de presença para este funcionário nesta data.");
        }
        if (Boolean.TRUE.equals(dto.getPresente())) {
            exigirDiaLivre(funcionario.getNome(), conflitosDeDia(java.util.Set.of(dto.getFuncionarioId()),
                    dto.getData(), dto.getData(), dto.getObraId()).get(new ChaveDia(dto.getFuncionarioId(), dto.getData())), dto.getData());
        }

        Presenca presenca = new Presenca();
        presenca.setFuncionario(funcionario);
        presenca.setObra(obra);
        presenca.setData(dto.getData());
        presenca.setPresente(dto.getPresente());
        presenca.setHorarioEntrada(dto.getHorarioEntrada());
        presenca.setHorarioSaida(dto.getHorarioSaida());

        Presenca salva = presencaRepository.save(presenca);
        return converterParaResponseDto(salva);
    }

    public List<PresencaListarDto> listarPorObraEData(Long obraId, LocalDate data) {
        acesso.exigirObra(obraId);
        if (!obraRepository.existsById(obraId)) throw new NotFoundException("Obra não encontrada.");
        if (data == null) throw new BadRequest("Informe uma data válida.");
        // Buscar todas as alocações da obra
        List<AlocacaoObra> alocacoes = alocacaoObraRepository.findByObraId(obraId);
        
        // Buscar presenças já registradas para esta data
        // Indexa por funcionário uma única vez, em vez de varrer a lista para cada alocado.
        Map<Long, Presenca> presencaPorFuncionario = new HashMap<>();
        presencaRepository.findByObraIdAndData(obraId, data)
                .forEach(p -> presencaPorFuncionario.putIfAbsent(p.getFuncionario().getId(), p));
        
        return alocacoes.stream()
            .filter(a -> alocadoNaData(a, data))
            .collect(Collectors.toMap(a -> a.getFuncionario().getId(), a -> a, (a, b) -> a))
            .values().stream().map(alocacao -> {
            PresencaListarDto dto = new PresencaListarDto();
            
            // Buscar presença existente para este funcionário nesta data
            Optional<Presenca> presencaOpt = Optional.ofNullable(presencaPorFuncionario.get(alocacao.getFuncionario().getId()));
            
            if (presencaOpt.isPresent()) {
                Presenca presenca = presencaOpt.get();
                dto.setId(presenca.getId());
                dto.setPresente(presenca.getPresente());
                dto.setDesabilitado(false);
            } else {
                dto.setPresente(false);
                dto.setDesabilitado(false);
            }
            
            dto.setFuncionarioId(alocacao.getFuncionario().getId());
            dto.setFuncionarioNome(alocacao.getFuncionario().getNome());
            dto.setFuncionarioCargo(alocacao.getCargo().name());
            dto.setData(data);
            
            return dto;
        }).collect(Collectors.toList());
    }

    /**
     * Lista registros de presença existentes no intervalo (visão agregada semanal/período).
     * Diferente do dia único, não expande alocados sem registro.
     */
    public List<PresencaListarDto> listarPorObraEPeriodo(Long obraId, LocalDate from, LocalDate to) {
        acesso.exigirObra(obraId);
        if (!obraRepository.existsById(obraId)) {
            throw new NotFoundException("Obra não encontrada.");
        }
        if (from == null || to == null) {
            throw new BadRequest("Informe as datas inicial e final do período.");
        }
        if (to.isBefore(from)) {
            throw new BadRequest("A data final deve ser maior ou igual à data inicial.");
        }

        Map<Long, com.jaf.application.enums.FuncaoObra> cargoPorFuncionario = alocacaoObraRepository.findByObraId(obraId).stream()
                .collect(Collectors.toMap(
                        a -> a.getFuncionario().getId(),
                        AlocacaoObra::getCargo,
                        (primeiro, ignorado) -> primeiro
                ));

        return presencaRepository.findByObraIdAndDataBetween(obraId, from, to).stream()
                .sorted((a, b) -> {
                    int porData = b.getData().compareTo(a.getData());
                    if (porData != 0) return porData;
                    return a.getFuncionario().getNome().compareToIgnoreCase(b.getFuncionario().getNome());
                })
                .map(presenca -> {
                    PresencaListarDto dto = new PresencaListarDto();
                    dto.setId(presenca.getId());
                    dto.setFuncionarioId(presenca.getFuncionario().getId());
                    dto.setFuncionarioNome(presenca.getFuncionario().getNome());
                    com.jaf.application.enums.FuncaoObra cargo = cargoPorFuncionario.get(presenca.getFuncionario().getId());
                    dto.setFuncionarioCargo(cargo != null ? cargo.name() : "");
                    dto.setData(presenca.getData());
                    dto.setPresente(presenca.getPresente());
                    dto.setDesabilitado(false);
                    return dto;
                })
                .collect(Collectors.toList());
    }

    public PresencaResumoDto resumir(Long obraId, LocalDate from, LocalDate to) {
        acesso.exigirObra(obraId);
        if (!obraRepository.existsById(obraId)) throw new NotFoundException("Obra não encontrada.");
        if (from == null || to == null) throw new BadRequest("Informe as datas inicial e final do período.");
        if (to.isBefore(from)) throw new BadRequest("A data final deve ser maior ou igual à data inicial.");
        if (ChronoUnit.DAYS.between(from, to) + 1 > MAX_DIAS_RESUMO)
            throw new BadRequest("O período pode ter no máximo " + MAX_DIAS_RESUMO + " dias.");

        LocalDate hoje = hoje();
        Map<Long, List<AlocacaoObra>> alocacoesPorPessoa = alocacaoObraRepository.findByObraId(obraId).stream()
                .collect(Collectors.groupingBy(a -> a.getFuncionario().getId()));
        List<Presenca> registros = presencaRepository.findByObraIdAndDataBetween(obraId, from, to);

        // Quem esteve alocado em algum dia do período, mais quem tem registro nele (histórico de desalocados).
        Map<Long, Funcionario> pessoas = new HashMap<>();
        alocacoesPorPessoa.forEach((id, alocacoes) -> alocacoes.stream()
                .filter(a -> sobrepoePeriodo(a, from, to)).findFirst()
                .ifPresent(a -> pessoas.put(id, a.getFuncionario())));
        registros.forEach(p -> pessoas.putIfAbsent(p.getFuncionario().getId(), p.getFuncionario()));

        // Dias já ocupados fora desta obra (trabalho em outra obra, folga ou atestado) não são pendência daqui.
        Map<ChaveDia, StatusPresencaDia> ocupados = diasOcupados(pessoas.keySet(), from, to, obraId);

        Map<Long, Map<LocalDate, Presenca>> registroPorPessoaEDia = registros.stream().collect(Collectors.groupingBy(
                p -> p.getFuncionario().getId(),
                Collectors.toMap(Presenca::getData, p -> p, (a, b) -> a.getId() > b.getId() ? a : b)));

        List<PresencaResumoDto.Colaborador> colaboradores = pessoas.values().stream()
                .sorted(Comparator.comparing(f -> f.getNome() == null ? "" : f.getNome(), String.CASE_INSENSITIVE_ORDER))
                .map(funcionario -> {
                    List<AlocacaoObra> alocacoes = alocacoesPorPessoa.getOrDefault(funcionario.getId(), List.of());
                    Map<LocalDate, Presenca> doFuncionario = registroPorPessoaEDia.getOrDefault(funcionario.getId(), Map.of());
                    List<PresencaResumoDto.Dia> dias = from.datesUntil(to.plusDays(1)).map(dia -> {
                        Presenca registro = doFuncionario.get(dia);
                        if (registro != null) {
                            var status = Boolean.TRUE.equals(registro.getPresente()) ? StatusPresencaDia.PRESENTE : StatusPresencaDia.AUSENTE;
                            return new PresencaResumoDto.Dia(dia, status, registro.getId());
                        }
                        var status = statusSemRegistro(dia, alocacoes, hoje);
                        if (status == StatusPresencaDia.PENDENTE || status == StatusPresencaDia.FIM_DE_SEMANA) {
                            status = ocupados.getOrDefault(new ChaveDia(funcionario.getId(), dia), status);
                        }
                        return new PresencaResumoDto.Dia(dia, status, null);
                    }).toList();
                    return new PresencaResumoDto.Colaborador(
                            funcionario.getId(), funcionario.getNome(), cargoNoPeriodo(funcionario, alocacoes, from, to), dias);
                })
                .toList();

        return new PresencaResumoDto(from, to, hoje, colaboradores);
    }

    /** Atalho para um único dia: mesmo comportamento de {@link #registrar}. */
    @Transactional
    public void registrarDia(Long obraId, LocalDate data, PresencaDiaRequest request) {
        if (data == null) throw new BadRequest("Informe uma data válida.");
        registrar(obraId, new PresencaRegistrosRequest(request.registros().stream()
                .map(item -> new PresencaRegistrosRequest.Item(data, item.funcionarioId(), item.presente()))
                .toList()));
    }

    /**
     * Upsert de registros em um ou mais dias (uma célula, o dia da equipe ou "preencher o mês").
     * Valida todos os itens antes de gravar: um item inválido não deixa nada gravado pela metade.
     */
    @Transactional
    public void registrar(Long obraId, PresencaRegistrosRequest request) {
        acesso.exigirObra(obraId);
        Obra obra = obraRepository.findById(obraId)
                .orElseThrow(() -> new NotFoundException("Obra não encontrada."));

        List<PresencaRegistrosRequest.Item> itens = request.registros();
        LocalDate hoje = hoje();
        if (itens.stream().anyMatch(item -> item.data().isAfter(hoje)))
            throw new BadRequest("Não é possível registrar presença em data futura.");
        if (itens.stream().map(item -> new ChaveDia(item.funcionarioId(), item.data())).distinct().count() != itens.size())
            throw new BadRequest("Cada colaborador deve aparecer uma única vez por dia.");

        LocalDate inicio = itens.stream().map(PresencaRegistrosRequest.Item::data).min(Comparator.naturalOrder()).orElseThrow();
        LocalDate fim = itens.stream().map(PresencaRegistrosRequest.Item::data).max(Comparator.naturalOrder()).orElseThrow();
        Map<Long, List<AlocacaoObra>> alocacoesPorPessoa = alocacaoObraRepository.findByObraId(obraId).stream()
                .collect(Collectors.groupingBy(a -> a.getFuncionario().getId()));
        Map<ChaveDia, Presenca> existentes = presencaRepository.findByObraIdAndDataBetween(obraId, inicio, fim).stream()
                .collect(Collectors.toMap(p -> new ChaveDia(p.getFuncionario().getId(), p.getData()), p -> p,
                        (a, b) -> a.getId() > b.getId() ? a : b));
        boolean podeRegistrar = acesso.possuiPermissao(Permissao.REGISTRAR_PRESENCA);
        boolean podeEditar = acesso.possuiPermissao(Permissao.EDITAR_PRESENCA);
        // Um local por dia: quem já está em outra obra, de folga ou com atestado no dia não pode constar como presente aqui.
        Map<ChaveDia, String> conflitos = conflitosDeDia(
                itens.stream().map(PresencaRegistrosRequest.Item::funcionarioId).collect(Collectors.toSet()), inicio, fim, obraId);

        List<Presenca> alterados = new ArrayList<>();
        for (PresencaRegistrosRequest.Item item : itens) {
            LocalDate data = item.data();
            AlocacaoObra alocacao = alocacoesPorPessoa.getOrDefault(item.funcionarioId(), List.of()).stream()
                    .filter(a -> alocadoNaData(a, data)).findFirst()
                    .orElseThrow(() -> new Conflict(nomeOuPadrao(alocacoesPorPessoa.get(item.funcionarioId()))
                            + " não está alocado nesta obra em " + data.format(DATA_BR) + "."));

            if (Boolean.TRUE.equals(item.presente())) {
                exigirDiaLivre(alocacao.getFuncionario().getNome(), conflitos.get(new ChaveDia(item.funcionarioId(), data)), data);
            }

            Presenca presenca = existentes.get(new ChaveDia(item.funcionarioId(), data));
            if (presenca == null) {
                if (!podeRegistrar) throw new Forbidden("Você não tem permissão para registrar presença.");
                presenca = new Presenca();
                presenca.setFuncionario(alocacao.getFuncionario());
                presenca.setObra(obra);
                presenca.setData(data);
            } else if (item.presente().equals(presenca.getPresente())) {
                continue;
            } else if (!podeEditar) {
                throw new Forbidden("Você não tem permissão para alterar uma presença já registrada.");
            }

            presenca.setPresente(item.presente());
            if (!item.presente()) {
                presenca.setHorarioEntrada(null);
                presenca.setHorarioSaida(null);
            }
            alterados.add(presenca);
        }
        presencaRepository.saveAll(alterados);
    }

    public PresencaResponseDto buscarPorId(Long id) {
        Presenca presenca = presencaRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Presença não encontrada."));
        acesso.exigirObra(presenca.getObra().getId());
        return converterParaResponseDto(presenca);
    }

    public PresencaResponseDto atualizar(Long id, PresencaDto dto) {
        Presenca existente = presencaRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Presença não encontrada."));
        acesso.exigirObra(existente.getObra().getId());
        acesso.exigirObra(dto.getObraId());
        validarManual(dto);

        var funcionario = funcionarioRepository.findById(dto.getFuncionarioId())
                .orElseThrow(() -> new NotFoundException("Funcionario não encontrado."));
        
        var obra = obraRepository.findById(dto.getObraId())
                .orElseThrow(() -> new NotFoundException("Obra não encontrada."));

        // Verificar se existe outra presença para o mesmo funcionário/obra/data (excluindo a atual)
        Optional<Presenca> duplicata = presencaRepository.findByFuncionarioIdAndObraIdAndData(
                dto.getFuncionarioId(), dto.getObraId(), dto.getData());
        
        if (duplicata.isPresent() && !duplicata.get().getId().equals(id)) {
            throw new Conflict("Já existe registro de presença para este funcionário nesta data.");
        }

        if (Boolean.TRUE.equals(dto.getPresente())) {
            exigirDiaLivre(funcionario.getNome(), conflitosDeDia(java.util.Set.of(dto.getFuncionarioId()),
                    dto.getData(), dto.getData(), dto.getObraId()).get(new ChaveDia(dto.getFuncionarioId(), dto.getData())), dto.getData());
        }

        existente.setFuncionario(funcionario);
        existente.setObra(obra);
        existente.setData(dto.getData());
        existente.setPresente(dto.getPresente());
        existente.setHorarioEntrada(dto.getHorarioEntrada());
        existente.setHorarioSaida(dto.getHorarioSaida());

        Presenca atualizada = presencaRepository.save(existente);
        return converterParaResponseDto(atualizada);
    }

    public void deletar(Long id) {
        Presenca existente = presencaRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Presença não encontrada."));
        acesso.exigirObra(existente.getObra().getId());
        presencaRepository.deleteById(id);
    }

    public void alternarPresenca(Long id) {
        Presenca presenca = presencaRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Presença não encontrada."));
        acesso.exigirObra(presenca.getObra().getId());
        if (presenca.getData().isAfter(hoje())) throw new BadRequest("Não é possível registrar presença futura.");
        presenca.setPresente(!presenca.getPresente());
        if (!presenca.getPresente()) {
            presenca.setHorarioEntrada(null);
            presenca.setHorarioSaida(null);
        }
        presencaRepository.save(presenca);
    }

    private record ChaveDia(Long funcionarioId, LocalDate data) {
    }

    /** Dias em que a pessoa já tem trabalho em outra obra, folga ou atestado, com o motivo para a mensagem. */
    private Map<ChaveDia, String> conflitosDeDia(java.util.Collection<Long> pessoas, LocalDate de, LocalDate ate, Long obraId) {
        Map<ChaveDia, String> conflitos = new HashMap<>();
        if (pessoas.isEmpty()) return conflitos;
        presencaRepository.findByFuncionarioIdInAndDataBetweenAndPresenteTrueAndObraIdNot(pessoas, de, ate, obraId)
                .forEach(p -> conflitos.putIfAbsent(new ChaveDia(p.getFuncionario().getId(), p.getData()),
                        "já está registrado como presente em " + p.getObra().getTitulo()));
        diasEspeciais.findByFuncionarioIdInAndDataBetween(pessoas, de, ate)
                .forEach(d -> conflitos.putIfAbsent(new ChaveDia(d.getFuncionario().getId(), d.getData()),
                        d.getTipo() == com.jaf.application.enums.TipoDiaEspecial.ATESTADO ? "está com atestado" : "está de folga"));
        return conflitos;
    }

    private Map<ChaveDia, StatusPresencaDia> diasOcupados(java.util.Collection<Long> pessoas, LocalDate de, LocalDate ate, Long obraId) {
        Map<ChaveDia, StatusPresencaDia> ocupados = new HashMap<>();
        if (pessoas.isEmpty()) return ocupados;
        presencaRepository.findByFuncionarioIdInAndDataBetweenAndPresenteTrueAndObraIdNot(pessoas, de, ate, obraId)
                .forEach(p -> ocupados.putIfAbsent(new ChaveDia(p.getFuncionario().getId(), p.getData()), StatusPresencaDia.OUTRA_OBRA));
        diasEspeciais.findByFuncionarioIdInAndDataBetween(pessoas, de, ate)
                .forEach(d -> ocupados.put(new ChaveDia(d.getFuncionario().getId(), d.getData()),
                        d.getTipo() == com.jaf.application.enums.TipoDiaEspecial.ATESTADO ? StatusPresencaDia.ATESTADO : StatusPresencaDia.FOLGA));
        return ocupados;
    }

    private void exigirDiaLivre(String nome, String motivo, LocalDate data) {
        if (motivo != null) {
            throw new Conflict(nome + " " + motivo + " em " + data.format(DATA_BR)
                    + ". Para alterar o dia, use o controle de presença por pessoa.");
        }
    }

    private static LocalDate hoje() {
        return LocalDate.now();
    }

    private StatusPresencaDia statusSemRegistro(LocalDate dia, List<AlocacaoObra> alocacoes, LocalDate hoje) {
        if (alocacoes.stream().noneMatch(a -> alocadoNaData(a, dia))) return StatusPresencaDia.NAO_ALOCADO;
        if (dia.isAfter(hoje)) return StatusPresencaDia.FUTURO;
        if (dia.getDayOfWeek() == DayOfWeek.SATURDAY || dia.getDayOfWeek() == DayOfWeek.SUNDAY)
            return StatusPresencaDia.FIM_DE_SEMANA;
        return StatusPresencaDia.PENDENTE;
    }

    private boolean sobrepoePeriodo(AlocacaoObra alocacao, LocalDate from, LocalDate to) {
        return (alocacao.getDtInicio() == null || !alocacao.getDtInicio().isAfter(to))
                && (alocacao.getDtFim() == null || !alocacao.getDtFim().isBefore(from));
    }

    /** Função na obra: a alocação mais recente que cobre o período; sem ela, qualquer alocação; sem nenhuma, o cargo global. */
    private String cargoNoPeriodo(Funcionario funcionario, List<AlocacaoObra> alocacoes, LocalDate from, LocalDate to) {
        Comparator<AlocacaoObra> maisRecente = Comparator.comparing(
                AlocacaoObra::getDtInicio, Comparator.nullsFirst(Comparator.naturalOrder()));
        // A função na obra (FuncaoObra) e o cargo global (Cargo) são enums diferentes; o quadro só exibe o nome.
        return alocacoes.stream().filter(a -> a.getCargo() != null && sobrepoePeriodo(a, from, to)).max(maisRecente)
                .or(() -> alocacoes.stream().filter(a -> a.getCargo() != null).max(maisRecente))
                .map(a -> a.getCargo().name())
                .orElse(funcionario.getCargoGlobal() != null ? funcionario.getCargoGlobal().name() : "");
    }

    private String nomeOuPadrao(List<AlocacaoObra> alocacoes) {
        return alocacoes == null || alocacoes.isEmpty() ? "O colaborador informado" : alocacoes.get(0).getFuncionario().getNome();
    }

    private boolean alocadoNaData(AlocacaoObra alocacao, LocalDate data) {
        return (alocacao.getDtInicio() == null || !data.isBefore(alocacao.getDtInicio()))
                && (alocacao.getDtFim() == null || !data.isAfter(alocacao.getDtFim()));
    }

    private void validarManual(PresencaDto dto) {
        if (dto.getData() == null || dto.getData().isAfter(hoje()))
            throw new BadRequest("Presença exige data não futura.");
        if (alocacaoObraRepository.findByFuncionarioIdAndObraId(dto.getFuncionarioId(), dto.getObraId())
                .stream().noneMatch(a -> alocadoNaData(a, dto.getData())))
            throw new Conflict("Funcionário não está alocado na obra na data informada.");
        if (Boolean.FALSE.equals(dto.getPresente()) && (dto.getHorarioEntrada() != null || dto.getHorarioSaida() != null))
            throw new BadRequest("Ausência não pode ter horários.");
        if (dto.getHorarioSaida() != null && (dto.getHorarioEntrada() == null || !dto.getHorarioSaida().isAfter(dto.getHorarioEntrada())))
            throw new BadRequest("Saída deve ser posterior à entrada.");
    }

    private PresencaResponseDto converterParaResponseDto(Presenca presenca) {
        PresencaResponseDto dto = new PresencaResponseDto();
        dto.setId(presenca.getId());
        dto.setFuncionarioId(presenca.getFuncionario().getId());
        dto.setFuncionarioNome(presenca.getFuncionario().getNome());
        dto.setObraId(presenca.getObra().getId());
        dto.setObraTitulo(presenca.getObra().getTitulo());
        dto.setData(presenca.getData());
        dto.setPresente(presenca.getPresente());
        dto.setHorarioEntrada(presenca.getHorarioEntrada());
        dto.setHorarioSaida(presenca.getHorarioSaida());
        return dto;
    }
}
