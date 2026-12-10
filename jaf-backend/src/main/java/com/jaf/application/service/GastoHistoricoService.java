package com.jaf.application.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jaf.application.dto.GastoHistoricoResponse;
import com.jaf.application.dto.GastoHistoricoResponse.Alteracao;
import com.jaf.application.dto.GastoResponse;
import com.jaf.application.dto.PainelObraResponse;
import com.jaf.application.dto.PeriodoEdicaoGastoResponse;
import com.jaf.application.exceptions.BadRequest;
import com.jaf.application.exceptions.NotFoundException;
import com.jaf.application.model.Funcionario;
import com.jaf.application.model.Gasto;
import com.jaf.application.model.GastoHistorico;
import com.jaf.application.repository.GastoHistoricoRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** Histórico de edições dos gastos: grava quem mudou o quê e quando, e consulta com filtros. */
@Service
public class GastoHistoricoService {
    /** Teto de entradas por consulta: o modal agrupa por gasto e filtra por data/usuário para chegar nas mais antigas. */
    static final int LIMITE = 500;
    /** Teto de edições lidas para o resumo do painel (um mês de uma obra fica muito abaixo disso). */
    static final int LIMITE_PAINEL = 5000;
    static final int RECENTES_PAINEL = 5;

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final TypeReference<List<Alteracao>> LISTA_ALTERACOES = new TypeReference<>() {
    };
    private static final LocalDateTime INICIO = LocalDateTime.of(2000, 1, 1, 0, 0);
    private static final LocalDateTime FIM = LocalDateTime.of(9999, 1, 1, 0, 0);
    /** Campos monitorados, na ordem em que aparecem na tela. */
    private static final Map<String, String> ROTULOS = new LinkedHashMap<>();

    static {
        ROTULOS.put("descricao", "Descrição");
        ROTULOS.put("valor", "Valor");
        ROTULOS.put("responsavel", "Responsável");
        ROTULOS.put("categoria", "Categoria");
        ROTULOS.put("metodoPagamento", "Método de pagamento");
        ROTULOS.put("etapa", "Etapa");
        ROTULOS.put("dtGasto", "Data");
        ROTULOS.put("obra", "Obra");
    }

    private final GastoHistoricoRepository historico;
    private final AcessoObraService acesso;

    public GastoHistoricoService(GastoHistoricoRepository historico, AcessoObraService acesso) {
        this.historico = historico;
        this.acesso = acesso;
    }

    /** Foto dos campos monitorados, para comparar antes e depois de uma edição. */
    public Map<String, String> fotografar(Gasto gasto) {
        Map<String, String> foto = new LinkedHashMap<>();
        foto.put("descricao", texto(gasto.getDescricao()));
        foto.put("valor", gasto.getValor() == null ? "" : gasto.getValor().setScale(2, RoundingMode.HALF_UP).toPlainString());
        foto.put("responsavel", gasto.getFuncionario() == null ? "" : texto(gasto.getFuncionario().getNome()));
        foto.put("responsavelId", gasto.getFuncionario() == null ? "" : String.valueOf(gasto.getFuncionario().getId()));
        foto.put("categoria", texto(gasto.getCategoria()));
        foto.put("metodoPagamento", texto(gasto.getMetodoPagamento()));
        foto.put("etapa", texto(gasto.getEtapa()));
        foto.put("dtGasto", gasto.getDtGasto() == null ? "" : gasto.getDtGasto().toString());
        foto.put("obra", gasto.getObra() == null ? "" : texto(gasto.getObra().getTitulo()));
        foto.put("obraId", gasto.getObra() == null ? "" : String.valueOf(gasto.getObra().getId()));
        return foto;
    }

    @Transactional
    public void registrarCriacao(Gasto gasto) {
        gravar(gasto, GastoHistorico.CRIACAO, List.of());
    }

    /** Grava uma entrada só se algum campo monitorado mudou (salvar sem alterar nada não polui o histórico). */
    @Transactional
    public void registrarEdicao(Gasto gasto, Map<String, String> antes) {
        registrarEdicao(gasto, antes, null);
    }

    /** Com {@code restauradoDe}, a entrada é uma restauração (volta a uma versão antiga) e aponta para a versão de origem. */
    @Transactional
    public void registrarEdicao(Gasto gasto, Map<String, String> antes, Long restauradoDe) {
        Map<String, String> depois = fotografar(gasto);
        List<Alteracao> alteracoes = new ArrayList<>();
        ROTULOS.forEach((campo, rotulo) -> {
            if (!Objects.equals(antes.get(campo), depois.get(campo))) {
                String chaveId = chaveId(campo);
                alteracoes.add(new Alteracao(campo, rotulo, antes.get(campo), depois.get(campo),
                        chaveId == null ? null : idOuNulo(antes.get(chaveId)), chaveId == null ? null : idOuNulo(depois.get(chaveId))));
            }
        });
        if (!alteracoes.isEmpty()) {
            gravar(gasto, restauradoDe == null ? GastoHistorico.EDICAO : GastoHistorico.RESTAURACAO, alteracoes, restauradoDe);
        }
    }

    /**
     * Como o gasto estava logo depois de uma entrada do histórico: o estado atual com todas as alterações
     * posteriores desfeitas, da mais nova para a mais antiga. Responsável/obra sem id gravado (entradas antigas)
     * voltam com o id em branco, e o chamador recusa a restauração.
     */
    @Transactional(readOnly = true)
    public Map<String, String> estadoApos(Gasto gasto, Long entradaId) {
        GastoHistorico alvo = historico.findById(entradaId)
                .filter(e -> e.getGasto().getId().equals(gasto.getId()))
                .orElseThrow(() -> new NotFoundException("Versão do histórico não encontrada."));
        Map<String, String> estado = fotografar(gasto);
        for (GastoHistorico posterior : historico.findByGastoIdAndIdGreaterThanOrderByIdDesc(gasto.getId(), alvo.getId())) {
            for (Alteracao alteracao : deJson(posterior.getAlteracoes())) {
                estado.put(alteracao.campo(), alteracao.antes());
                String chaveId = chaveId(alteracao.campo());
                if (chaveId != null) estado.put(chaveId, alteracao.antesId() == null ? "" : String.valueOf(alteracao.antesId()));
            }
        }
        return estado;
    }

    private static String chaveId(String campo) {
        return switch (campo) {
            case "responsavel" -> "responsavelId";
            case "obra" -> "obraId";
            default -> null;
        };
    }

    private static Long idOuNulo(String valor) {
        return valor == null || valor.isBlank() ? null : Long.valueOf(valor);
    }

    private void gravar(Gasto gasto, String tipo, List<Alteracao> alteracoes) {
        gravar(gasto, tipo, alteracoes, null);
    }

    private void gravar(Gasto gasto, String tipo, List<Alteracao> alteracoes, Long restauradoDe) {
        Funcionario autor = acesso.atual();
        GastoHistorico entrada = new GastoHistorico();
        entrada.setGasto(gasto);
        entrada.setTipo(tipo);
        entrada.setUsuarioId(autor.getId());
        entrada.setUsuarioNome(autor.getNome() == null ? "Usuário" : autor.getNome());
        entrada.setAlteracoes(paraJson(alteracoes));
        entrada.setRestauradoDe(restauradoDe);
        historico.save(entrada);
    }

    /**
     * Histórico dos gastos de uma obra. {@code gastoId}, {@code usuarioId} e as datas são filtros opcionais;
     * o dia final é inclusivo. Quem consulta precisa ter acesso à obra.
     */
    @Transactional(readOnly = true)
    public GastoHistoricoResponse.Lista listar(Long obraId, Long gastoId, Long usuarioId, LocalDate de, LocalDate ate) {
        acesso.exigirObra(obraId);
        if (de != null && ate != null && de.isAfter(ate)) {
            throw new BadRequest("A data inicial não pode ser posterior à data final.");
        }
        List<GastoHistorico> encontrados = historico.buscar(obraId, gastoId == null ? 0L : gastoId,
                usuarioId == null ? 0L : usuarioId,
                de == null ? INICIO : de.atStartOfDay(),
                ate == null ? FIM : ate.plusDays(1).atStartOfDay(),
                PageRequest.of(0, LIMITE + 1));
        boolean truncado = encontrados.size() > LIMITE;
        List<GastoHistorico> recortadas = encontrados.stream().limit(LIMITE).toList();
        Map<Long, GastoHistorico> origens = new java.util.HashMap<>();
        historico.findAllById(recortadas.stream().map(GastoHistorico::getRestauradoDe).filter(Objects::nonNull).distinct().toList())
                .forEach(origem -> origens.put(origem.getId(), origem));
        // A numeração considera todas as entradas do gasto, não só as que passaram nos filtros.
        Map<Long, Versao> versoes = versoes(recortadas.stream().map(e -> e.getGasto().getId()).distinct().toList());
        List<GastoHistoricoResponse> itens = recortadas.stream()
                .map(e -> resposta(e, origens.get(e.getRestauradoDe()), versoes)).toList();
        return new GastoHistoricoResponse.Lista(itens, truncado);
    }

    /** Número e vigência de uma versão: vale da entrada que a criou até a próxima ({@code null} = atual). */
    record Versao(int numero, LocalDateTime vigenteAte) {}

    /**
     * Numera as entradas de cada gasto em ordem: a criação é a versão 1. Gastos lançados antes do histórico existir
     * não têm a criação gravada; a primeira edição deles já é a versão 2.
     */
    private Map<Long, Versao> versoes(Collection<Long> gastoIds) {
        Map<Long, Versao> versoes = new HashMap<>();
        linhasPorGasto(gastoIds).forEach((gastoId, linhas) -> {
            int primeira = GastoHistorico.CRIACAO.equals(linhas.get(0).getTipo()) ? 1 : 2;
            for (int i = 0; i < linhas.size(); i++) {
                LocalDateTime ate = i + 1 < linhas.size() ? linhas.get(i + 1).getCriadoEm() : null;
                versoes.put(linhas.get(i).getId(), new Versao(primeira + i, ate));
            }
        });
        return versoes;
    }

    /** Resumo das edições de cada gasto (para a tabela); gastos nunca editados ficam fora do mapa. */
    @Transactional(readOnly = true)
    public Map<Long, GastoResponse.Edicoes> resumoEdicoes(Collection<Long> gastoIds) {
        Map<Long, GastoResponse.Edicoes> resumo = new HashMap<>();
        linhasPorGasto(gastoIds).forEach((gastoId, linhas) -> {
            List<GastoHistoricoRepository.Linha> edicoes = linhas.stream()
                    .filter(l -> !GastoHistorico.CRIACAO.equals(l.getTipo())).toList();
            if (edicoes.isEmpty()) return;
            int primeira = GastoHistorico.CRIACAO.equals(linhas.get(0).getTipo()) ? 1 : 2;
            var ultima = edicoes.get(edicoes.size() - 1);
            resumo.put(gastoId, new GastoResponse.Edicoes(primeira + linhas.size() - 1, edicoes.size(),
                    ultima.getCriadoEm(), ultima.getUsuarioNome()));
        });
        return resumo;
    }

    private Map<Long, List<GastoHistoricoRepository.Linha>> linhasPorGasto(Collection<Long> gastoIds) {
        if (gastoIds.isEmpty()) return Map.of();
        Map<Long, List<GastoHistoricoRepository.Linha>> porGasto = new LinkedHashMap<>();
        for (var linha : historico.linhas(gastoIds)) {
            porGasto.computeIfAbsent(linha.getGastoId(), id -> new ArrayList<>()).add(linha);
        }
        return porGasto;
    }

    /**
     * Edições dos gastos com data no período, para o painel da obra: quantos gastos mudaram, quantas edições,
     * quanto o total mudou por causa delas e as mais recentes.
     */
    @Transactional(readOnly = true)
    public PainelObraResponse.Edicoes resumoPainel(Long obraId, LocalDate de, LocalDate ate, PeriodoEdicaoGastoResponse periodo) {
        List<GastoHistorico> edicoes = historico.edicoesDoPeriodo(obraId, de, ate, PageRequest.of(0, LIMITE_PAINEL));
        BigDecimal diferenca = BigDecimal.ZERO;
        for (GastoHistorico edicao : edicoes) {
            for (Alteracao alteracao : deJson(edicao.getAlteracoes())) {
                if ("valor".equals(alteracao.campo())) diferenca = diferenca.add(numero(alteracao.depois()).subtract(numero(alteracao.antes())));
            }
        }
        List<GastoHistorico> recentes = edicoes.stream().limit(RECENTES_PAINEL).toList();
        Map<Long, Versao> versoes = versoes(recentes.stream().map(e -> e.getGasto().getId()).distinct().toList());
        List<PainelObraResponse.EdicaoRecente> itens = recentes.stream()
                .map(e -> new PainelObraResponse.EdicaoRecente(e.getId(), e.getGasto().getId(), e.getGasto().getDescricao(),
                        e.getTipo(), e.getUsuarioNome(), e.getCriadoEm(),
                        deJson(e.getAlteracoes()).stream().map(Alteracao::rotulo).toList(),
                        versoes.containsKey(e.getId()) ? versoes.get(e.getId()).numero() : 0))
                .toList();
        long gastos = edicoes.stream().map(e -> e.getGasto().getId()).distinct().count();
        return new PainelObraResponse.Edicoes(gastos, edicoes.size(), diferenca, itens, periodo);
    }

    private static BigDecimal numero(String valor) {
        try {
            return valor == null || valor.isBlank() ? BigDecimal.ZERO : new BigDecimal(valor);
        } catch (NumberFormatException e) {
            return BigDecimal.ZERO;
        }
    }

    @Transactional(readOnly = true)
    public List<GastoHistoricoResponse.Editor> editores(Long obraId) {
        acesso.exigirObra(obraId);
        return historico.editores(obraId).stream()
                .map(editor -> new GastoHistoricoResponse.Editor(editor.getId(), editor.getNome()))
                .toList();
    }

    private GastoHistoricoResponse resposta(GastoHistorico entrada, GastoHistorico origem, Map<Long, Versao> versoes) {
        Gasto gasto = entrada.getGasto();
        var restaurada = origem == null ? null
                : new GastoHistoricoResponse.VersaoRestaurada(origem.getId(), origem.getUsuarioNome(), origem.getCriadoEm(),
                        versoes.containsKey(origem.getId()) ? versoes.get(origem.getId()).numero() : 0);
        Versao versao = versoes.getOrDefault(entrada.getId(), new Versao(0, null));
        return new GastoHistoricoResponse(entrada.getId(), gasto.getId(), gasto.getDescricao(), entrada.getTipo(),
                entrada.getUsuarioId(), entrada.getUsuarioNome(), entrada.getCriadoEm(), deJson(entrada.getAlteracoes()), restaurada,
                versao.numero(), versao.vigenteAte());
    }

    private static String texto(String valor) {
        return valor == null ? "" : valor;
    }

    private static String paraJson(List<Alteracao> alteracoes) {
        try {
            return JSON.writeValueAsString(alteracoes);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Não foi possível gravar o histórico do gasto.", e);
        }
    }

    private static List<Alteracao> deJson(String json) {
        try {
            return JSON.readValue(json, LISTA_ALTERACOES);
        } catch (JsonProcessingException e) {
            return List.of();
        }
    }
}
