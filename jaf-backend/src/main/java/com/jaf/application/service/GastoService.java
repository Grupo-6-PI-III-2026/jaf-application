package com.jaf.application.service;

import com.jaf.application.armazenamento.ArquivoService;
import com.jaf.application.dto.GastoDto;
import com.jaf.application.enums.Cargo;
import com.jaf.application.enums.StatusReembolso;
import com.jaf.application.enums.MetodoPagamento;
import com.jaf.application.exceptions.BadRequest;
import com.jaf.application.exceptions.Conflict;
import com.jaf.application.exceptions.Forbidden;
import com.jaf.application.exceptions.NotFoundException;
import com.jaf.application.exceptions.StaleVersion;
import com.jaf.application.model.AlocacaoObra;
import com.jaf.application.model.Funcionario;
import com.jaf.application.model.Gasto;
import com.jaf.application.model.NotaFiscal;
import com.jaf.application.model.Obra;
import com.jaf.application.repository.AlocacaoObraRepository;
import com.jaf.application.repository.FuncionarioRepository;
import com.jaf.application.repository.GastoRepository;
import com.jaf.application.repository.GastoFiltro;
import com.jaf.application.repository.NotaFiscalRepository;
import com.jaf.application.repository.PagamentoReembolsoRepository;
import com.jaf.application.repository.ObraRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Service
public class GastoService {
    private final GastoRepository gastoRepository;
    private final FuncionarioRepository funcionarioRepository;
    private final ObraRepository obraRepository;
    private final AlocacaoObraRepository alocacaoObraRepository;
    private final AcessoObraService acesso;
    private final PagamentoReembolsoRepository pagamentos;
    private final NotaFiscalRepository notas;
    private final ArquivoService arquivos;
    private final GastoHistoricoService historico;
    private final PeriodoEdicaoGastoService periodoEdicao;

    @org.springframework.beans.factory.annotation.Value("${app.gasto.restringir-autor:false}")
    private boolean restringirAutor;

    public GastoService(GastoRepository gastoRepository,
                        FuncionarioRepository funcionarioRepository,
                        ObraRepository obraRepository,
                        AlocacaoObraRepository alocacaoObraRepository,
                        AcessoObraService acesso,
                        PagamentoReembolsoRepository pagamentos,
                        NotaFiscalRepository notas,
                        ArquivoService arquivos,
                        GastoHistoricoService historico,
                        PeriodoEdicaoGastoService periodoEdicao) {
        this.gastoRepository = gastoRepository;
        this.funcionarioRepository = funcionarioRepository;
        this.obraRepository = obraRepository;
        this.alocacaoObraRepository = alocacaoObraRepository;
        this.acesso = acesso;
        this.pagamentos = pagamentos;
        this.notas = notas;
        this.arquivos = arquivos;
        this.historico = historico;
        this.periodoEdicao = periodoEdicao;
    }

    @Transactional
    public Gasto criar(GastoDto dto) {
        acesso.exigirObra(dto.getObraId());
        validarAutoria(dto.getFuncionarioId(), null);
        validarFlag(dto, BigDecimal.ZERO);
        Funcionario funcionario = funcionarioRepository.findById(dto.getFuncionarioId())
                .orElseThrow(() -> new NotFoundException("Usuario nao encontrado."));
        Obra obra = obraRepository.findById(dto.getObraId())
                .orElseThrow(() -> new NotFoundException("Obra nao encontrada."));
        validarStatusObra(obra);

        if (!alocacaoObraRepository.existsAtiva(funcionario.getId(), obra.getId(), java.time.LocalDate.now())) {
            throw new Forbidden("Funcionario nao esta alocado nesta obra e nao pode registrar gastos.");
        }

        Gasto gasto = new Gasto();
        gasto.setDescricao(dto.getDescricao());
        gasto.setCategoria(dto.getCategoria());
        boolean reembolsavel = ehReembolso(dto.getMetodoPagamento());
        gasto.setMetodoPagamento(reembolsavel ? "REEMBOLSO" : normalizarMetodo(dto.getMetodoPagamento()));
        gasto.setReembolsavel(reembolsavel);
        gasto.setEtapa(dto.getEtapa());
        gasto.setValor(dto.getValor());
        gasto.setDtGasto(dto.getDtGasto());
        gasto.setReembolsoConcluido(reembolsavel ? false : null);
        gasto.setFuncionario(funcionario);
        gasto.setObra(obra);
        Gasto salvo = gastoRepository.save(gasto);
        historico.registrarCriacao(salvo);
        AuditLog.registrar("GASTO_CRIADO", "Gasto", salvo.getId(), null, resumo(salvo));
        return salvo;
    }

    public List<Gasto> listarPorUsuario(String email, Long obraId) {
        Funcionario funcionario = funcionarioRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new NotFoundException("Usuario nao encontrado."));

        if (funcionario.getCargoGlobal() == Cargo.ADMIN) {
            if (obraId != null) {
                return gastoRepository.findByObraId(obraId);
            }
            return gastoRepository.findAll();
        }

        List<AlocacaoObra> alocacoes = alocacaoObraRepository.findByFuncionarioId(funcionario.getId());
        if (alocacoes.isEmpty()) {
            return Collections.emptyList();
        }

        Set<Long> obraIds = new HashSet<>();
        alocacoes.forEach(alocacao -> obraIds.add(alocacao.getObra().getId()));
        if (obraId != null) {
            if (!obraIds.contains(obraId)) {
                return Collections.emptyList();
            }
            return gastoRepository.findByObraId(obraId);
        }
        return gastoRepository.findByObraIdIn(obraIds);
    }

    public Page<Gasto> listarPaginadoPorUsuario(String email, Long obraId, int page, int size, String sortBy, String sortDir, String categoria, String metodoPagamento) {
        return listarPaginadoFiltrado(obraId, null, categoria, metodoPagamento, null, null, null, page, size, sortBy, sortDir);
    }

    public Gasto buscarPorId(Long id) {
        return gastoRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Gasto nao encontrado."));
    }

    public Gasto buscarPorIdComEscopo(Long id, String email) {
        Funcionario funcionario = funcionarioRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new NotFoundException("Usuario nao encontrado."));
        Gasto gasto = buscarPorId(id);

        if (funcionario.getCargoGlobal() == Cargo.ADMIN) {
            return gasto;
        }

        boolean alocado = alocacaoObraRepository.existsAtiva(funcionario.getId(), gasto.getObra().getId(), java.time.LocalDate.now());
        if (!alocado) {
            throw new Forbidden("Funcionario nao possui acesso a este gasto.");
        }
        return gasto;
    }

    private void validarAutoria(Long funcionarioId, Gasto existente) {
        if (!restringirAutor) return;
        Funcionario atual = acesso.atual();
        if (atual.getCargoGlobal() == Cargo.ADMIN || atual.getCargoGlobal() == Cargo.RESPONSAVEL_ADMINISTRATIVO) return;
        boolean proprio = atual.getId().equals(funcionarioId)
                && (existente == null || atual.getId().equals(existente.getFuncionario().getId()));
        if (!proprio) throw new Forbidden("Você só pode lançar ou editar gastos em seu próprio nome.");
    }

    private void validarStatusObra(Obra obra) {
        if ("CANCELADA".equals(obra.getStatus())) {
            throw new Conflict("Obra cancelada não aceita lançamentos de gastos.");
        }
        if ("CONCLUIDA".equals(obra.getStatus()) && !acesso.isAdmin()) {
            throw new Forbidden("Somente administradores podem lançar gastos em obra concluída.");
        }
    }

    @Transactional(readOnly = true)
    public java.util.Map<Long, BigDecimal> totaisPagos(java.util.Collection<Gasto> lista) {
        List<Long> ids = lista.stream().filter(Gasto::isReembolsavel).map(Gasto::getId).toList();
        if (ids.isEmpty()) return java.util.Map.of();
        return pagamentos.totaisPorGasto(ids).stream().collect(java.util.stream.Collectors.toMap(
                PagamentoReembolsoRepository.TotalPorGasto::getGastoId,
                PagamentoReembolsoRepository.TotalPorGasto::getTotalPago));
    }

    @Transactional
    public Gasto atualizar(Long id, GastoDto dto) {
        return atualizar(id, dto, null);
    }

    /**
     * Devolve o gasto à versão que ele tinha logo depois de uma entrada do histórico. Passa pelas mesmas regras de
     * uma edição comum (acesso, alocação, pagamentos...) e fica registrada como nova entrada, sem apagar nada.
     */
    @Transactional
    public Gasto restaurar(Long id, Long entradaId) {
        Gasto existente = gastoRepository.buscarParaAtualizar(id)
                .orElseThrow(() -> new NotFoundException("Gasto nao encontrado."));
        acesso.exigirObra(existente.getObra().getId());
        var alvo = historico.estadoApos(existente, entradaId);
        if (alvo.equals(historico.fotografar(existente))) throw new Conflict("O gasto já está nesta versão.");
        if (alvo.get("responsavelId").isBlank() || alvo.get("obraId").isBlank())
            throw new Conflict("Esta versão não pode ser restaurada: o histórico não guardou o responsável ou a obra.");
        GastoDto dto = new GastoDto();
        dto.setDescricao(alvo.get("descricao"));
        dto.setCategoria(alvo.get("categoria"));
        dto.setMetodoPagamento(alvo.get("metodoPagamento"));
        dto.setEtapa(alvo.get("etapa").isBlank() ? null : alvo.get("etapa"));
        dto.setValor(new BigDecimal(alvo.get("valor")));
        dto.setDtGasto(java.time.LocalDate.parse(alvo.get("dtGasto")));
        dto.setFuncionarioId(Long.valueOf(alvo.get("responsavelId")));
        dto.setObraId(Long.valueOf(alvo.get("obraId")));
        return atualizar(id, dto, entradaId);
    }

    private Gasto atualizar(Long id, GastoDto dto, Long restauradoDe) {
        Gasto existente = gastoRepository.buscarParaAtualizar(id)
                .orElseThrow(() -> new NotFoundException("Gasto nao encontrado."));
        acesso.exigirObra(existente.getObra().getId());
        acesso.exigirObra(dto.getObraId());
        periodoEdicao.exigirEdicaoLiberada(existente.getObra());
        if (!existente.getObra().getId().equals(dto.getObraId())) {
            obraRepository.findById(dto.getObraId()).ifPresent(periodoEdicao::exigirEdicaoLiberada);
        }
        if (dto.getVersao() != null && !dto.getVersao().equals(existente.getVersao())) {
            throw new StaleVersion();
        }
        validarAutoria(dto.getFuncionarioId(), existente);
        BigDecimal pago = pagamentos.totalPago(id);
        if (pagamentos.existsByGastoId(id)) {
            if (!existente.getFuncionario().getId().equals(dto.getFuncionarioId())
                    || !existente.getObra().getId().equals(dto.getObraId())
                    || !existente.getMetodoPagamento().equals(dto.getMetodoPagamento()))
                throw new Conflict("Gasto com pagamentos não permite alterar dono, obra ou método.");
            if (dto.getValor().compareTo(pago) < 0)
                throw new Conflict("Valor do gasto não pode ser menor que o total pago.");
            if (pagamentos.existsByGastoIdAndDataPagamentoBefore(id, dto.getDtGasto())) {
                throw new Conflict("Data do gasto não pode ser posterior a um pagamento já registrado.");
            }
        }
        validarFlag(dto, pago);
        Funcionario funcionario = funcionarioRepository.findById(dto.getFuncionarioId())
                .orElseThrow(() -> new NotFoundException("Usuario nao encontrado."));
        Obra obra = obraRepository.findById(dto.getObraId())
                .orElseThrow(() -> new NotFoundException("Obra nao encontrada."));
        validarStatusObra(obra);

        if (!alocacaoObraRepository.existsAtiva(funcionario.getId(), obra.getId(), java.time.LocalDate.now())) {
            throw new Forbidden("Funcionario nao esta alocado nesta obra.");
        }

        String antes = resumo(existente);
        var fotoAntes = historico.fotografar(existente);
        existente.setDescricao(dto.getDescricao());
        existente.setCategoria(dto.getCategoria());
        boolean reembolsavel = ehReembolso(dto.getMetodoPagamento());
        existente.setMetodoPagamento(reembolsavel ? "REEMBOLSO" : normalizarMetodo(dto.getMetodoPagamento()));
        existente.setReembolsavel(reembolsavel);
        existente.setEtapa(dto.getEtapa());
        existente.setValor(dto.getValor());
        existente.setDtGasto(dto.getDtGasto());
        existente.setReembolsoConcluido(reembolsavel ? pago.compareTo(dto.getValor()) == 0 : null);
        existente.setFuncionario(funcionario);
        existente.setObra(obra);
        Gasto salvo = gastoRepository.save(existente);
        historico.registrarEdicao(salvo, fotoAntes, restauradoDe);
        AuditLog.registrar("GASTO_ATUALIZADO", "Gasto", salvo.getId(), antes, resumo(salvo));
        return salvo;
    }

    @Transactional
    public void deletar(Long id) {
        Gasto gasto = gastoRepository.buscarParaAtualizar(id)
                .orElseThrow(() -> new NotFoundException("Gasto nao encontrado."));
        acesso.exigirObra(gasto.getObra().getId());
        periodoEdicao.exigirEdicaoLiberada(gasto.getObra());
        if (pagamentos.existsByGastoId(id))
            throw new Conflict("Gasto possui pagamentos; histórico não pode ser excluído.");
        String antes = resumo(gasto);
        // As notas pertencem só a este gasto: saem junto, e os arquivos só depois do commit.
        List<NotaFiscal> notasDoGasto = notas.findByGastoIdOrderByIdAsc(id);
        notas.deleteAll(notasDoGasto);
        gastoRepository.deleteById(id);
        notasDoGasto.forEach(nota -> arquivos.removerAposCommit(nota.getArquivoChave()));
        AuditLog.registrar("GASTO_EXCLUIDO", "Gasto", id, antes, null);
    }

    private String resumo(Gasto gasto) {
        return "valor=" + gasto.getValor() + ", data=" + gasto.getDtGasto() + ", categoria=" + gasto.getCategoria()
                + ", metodo=" + gasto.getMetodoPagamento() + ", etapa=" + gasto.getEtapa()
                + ", funcionarioId=" + (gasto.getFuncionario() == null ? null : gasto.getFuncionario().getId())
                + ", obraId=" + (gasto.getObra() == null ? null : gasto.getObra().getId());
    }

    private void validarFlag(GastoDto dto, BigDecimal pago) {
        boolean concluido = ehReembolso(dto.getMetodoPagamento()) && pago.compareTo(dto.getValor()) == 0;
        if (Boolean.TRUE.equals(dto.getReembolsoConcluido()) && !concluido)
            throw new BadRequest("Registre a quitação pelo endpoint de reembolsos, não pela flag legada.");
    }

    private boolean ehReembolso(String metodo) {
        return metodo != null && "REEMBOLSO".equalsIgnoreCase(metodo.trim());
    }

    private String normalizarMetodo(String metodo) {
        try {
            return MetodoPagamento.valueOf(metodo.trim().toUpperCase(java.util.Locale.ROOT)).name();
        } catch (IllegalArgumentException ex) {
            throw new BadRequest("Método de pagamento inválido.");
        }
    }

    private Specification<Gasto> filtro(Long obraId, Long funcionarioId,
            String categoria, String metodo, StatusReembolso status,
            java.time.LocalDate from, java.time.LocalDate to) {
        Funcionario usuario = acesso.atual();
        Set<Long> permitidas = usuario.getCargoGlobal() == Cargo.ADMIN ? null :
                alocacaoObraRepository.findByFuncionarioId(usuario.getId()).stream()
                        .map(a -> a.getObra().getId()).collect(java.util.stream.Collectors.toSet());
        return GastoFiltro.criar(permitidas, obraId, funcionarioId, categoria, metodo, status, from, to);
    }

    public List<Gasto> listarFiltrado(Long obraId, Long funcionarioId, String categoria, String metodo,
            StatusReembolso status, java.time.LocalDate from, java.time.LocalDate to) {
        validarPeriodo(from, to);
        return gastoRepository.findAll(filtro(obraId, funcionarioId, categoria, metodo, status, from, to));
    }

    public List<Gasto> listarFiltrado(Long obraId, Long funcionarioId, String categoria, String metodo,
            StatusReembolso status) {
        return listarFiltrado(obraId, funcionarioId, categoria, metodo, status, null, null);
    }

    public Page<Gasto> listarPaginadoFiltrado(Long obraId, Long funcionarioId, String categoria, String metodo,
            StatusReembolso status, java.time.LocalDate from, java.time.LocalDate to,
            int page, int size, String sortBy, String sortDir) {
        return listarPaginadoFiltrado(obraId, funcionarioId, categoria, metodo, status, from, to, null, false,
                page, size, sortBy, sortDir);
    }

    /** {@code editados}: só gastos que já foram editados ou restaurados depois de lançados. */
    public Page<Gasto> listarPaginadoFiltrado(Long obraId, Long funcionarioId, String categoria, String metodo,
            StatusReembolso status, java.time.LocalDate from, java.time.LocalDate to, String busca, boolean editados,
            int page, int size, String sortBy, String sortDir) {
        validarPeriodo(from, to);
        if (page < 0 || size < 1 || size > 200 || !Set.of("id", "dtGasto", "valor", "descricao", "categoria", "metodoPagamento", "etapa").contains(sortBy)
                || !("asc".equalsIgnoreCase(sortDir) || "desc".equalsIgnoreCase(sortDir)))
            throw new BadRequest("Paginação ou ordenação inválida (size: 1 a 200).");
        Specification<Gasto> especificacao = filtro(obraId, funcionarioId, categoria, metodo, status, from, to);
        if (busca != null && !busca.isBlank()) {
            especificacao = especificacao.and(GastoFiltro.busca(busca));
        }
        if (editados) especificacao = especificacao.and(GastoFiltro.editados());
        // O desempate por id mantém a ordem estável entre páginas quando o campo de ordenação se repete.
        Sort ordem = Sort.by(Sort.Direction.fromString(sortDir), sortBy);
        if (!"id".equals(sortBy)) ordem = ordem.and(Sort.by(Sort.Direction.DESC, "id"));
        return gastoRepository.findAll(especificacao, PageRequest.of(page, size, ordem));
    }

    public Page<Gasto> listarPaginadoFiltrado(Long obraId, Long funcionarioId, String categoria, String metodo,
            StatusReembolso status, int page, int size, String sortBy, String sortDir) {
        return listarPaginadoFiltrado(obraId, funcionarioId, categoria, metodo, status, null, null,
                page, size, sortBy, sortDir);
    }

    private void validarPeriodo(java.time.LocalDate from, java.time.LocalDate to) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new BadRequest("A data inicial não pode ser posterior à data final.");
        }
    }
}
