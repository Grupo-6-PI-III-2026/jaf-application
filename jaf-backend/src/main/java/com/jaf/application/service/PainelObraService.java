package com.jaf.application.service;

import com.jaf.application.dto.PainelObraResponse;
import com.jaf.application.dto.PainelObraResponse.Fatia;
import com.jaf.application.dto.PainelObraResponse.FatiaFuncionario;
import com.jaf.application.dto.PainelObraResponse.ReembolsoFuncionario;
import com.jaf.application.dto.PainelObraResponse.TotalMes;
import com.jaf.application.exceptions.BadRequest;
import com.jaf.application.exceptions.NotFoundException;
import com.jaf.application.model.Obra;
import com.jaf.application.repository.GastoRepository;
import com.jaf.application.repository.ObraRepository;
import com.jaf.application.repository.PagamentoReembolsoRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** Painel de fechamento da obra: quanto se gastou no mês, em quê, por quem e quanto falta reembolsar. */
@Service
public class PainelObraService {

    /** Valor do parâmetro {@code periodo} para ver a obra inteira. */
    public static final String OBRA_TODA = "obra";

    private static final LocalDate DATA_MINIMA = LocalDate.of(1900, 1, 1);
    private static final LocalDate DATA_MAXIMA = LocalDate.of(9999, 12, 31);

    private final GastoRepository gastos;
    private final ObraRepository obras;
    private final PagamentoReembolsoRepository pagamentos;
    private final AcessoObraService acesso;
    private final Clock businessClock;
    private final GastoHistoricoService historico;
    private final PeriodoEdicaoGastoService periodoEdicao;

    public PainelObraService(GastoRepository gastos, ObraRepository obras, PagamentoReembolsoRepository pagamentos,
                             AcessoObraService acesso, Clock businessClock, GastoHistoricoService historico,
                             PeriodoEdicaoGastoService periodoEdicao) {
        this.gastos = gastos;
        this.obras = obras;
        this.pagamentos = pagamentos;
        this.acesso = acesso;
        this.businessClock = businessClock;
        this.historico = historico;
        this.periodoEdicao = periodoEdicao;
    }

    /**
     * @param periodo "AAAA-MM", {@link #OBRA_TODA} ou {@code null} (abre no mês atual, se teve gasto; senão no último mês com gasto)
     */
    @Transactional(readOnly = true)
    public PainelObraResponse buscar(Long obraId, String periodo) {
        // Mostra orçamento e totais da obra: restrito a ADMIN, como a dashboard anterior.
        acesso.exigirAdmin();
        Obra obra = obras.findById(obraId).orElseThrow(() -> new NotFoundException("Obra não encontrada."));
        YearMonth atual = YearMonth.now(businessClock);

        List<TotalMes> totaisPorMes = gastos.totaisPorMes(obraId).stream()
                .map(t -> new TotalMes(YearMonth.of(t.getAno(), t.getMes()).toString(), t.getTotal()))
                .sorted(Comparator.comparing(TotalMes::mes))
                .toList();
        List<String> meses = totaisPorMes.stream().map(TotalMes::mes).sorted(Comparator.reverseOrder()).toList();

        YearMonth mes = resolverMes(periodo, meses, atual);
        LocalDate de = mes == null ? DATA_MINIMA : mes.atDay(1);
        LocalDate ate = mes == null ? DATA_MAXIMA : mes.atEndOfMonth();

        List<Fatia> porPagamento = fatias(gastos.totaisPorPagamento(obraId, de, ate));
        List<Fatia> porCategoria = fatias(gastos.totaisPorCategoria(obraId, de, ate));
        List<FatiaFuncionario> porFuncionario = gastos.totaisPorFuncionario(obraId, de, ate).stream()
                .map(t -> new FatiaFuncionario(t.getFuncionarioId(), t.getNome(), t.getTotal(), t.getQuantidade()))
                .sorted(Comparator.comparing(FatiaFuncionario::valor).reversed().thenComparing(FatiaFuncionario::nome))
                .toList();

        Map<Long, BigDecimal> pagos = pagamentos.pagoPorFuncionario(obraId, de, ate).stream()
                .collect(Collectors.toMap(PagamentoReembolsoRepository.PagoPorFuncionario::getFuncionarioId,
                        PagamentoReembolsoRepository.PagoPorFuncionario::getTotalPago));
        List<ReembolsoFuncionario> reembolsos = gastos.reembolsaveisPorFuncionario(obraId, de, ate).stream()
                .map(t -> {
                    BigDecimal pago = pagos.getOrDefault(t.getFuncionarioId(), BigDecimal.ZERO).min(t.getTotal());
                    return new ReembolsoFuncionario(t.getFuncionarioId(), t.getNome(), t.getTotal(), pago, t.getTotal().subtract(pago));
                })
                .sorted(Comparator.comparing(ReembolsoFuncionario::falta).reversed().thenComparing(ReembolsoFuncionario::nome))
                .toList();

        BigDecimal total = porPagamento.stream().map(Fatia::valor).reduce(BigDecimal.ZERO, BigDecimal::add);
        long quantidade = porPagamento.stream().mapToLong(Fatia::quantidade).sum();
        PainelObraResponse.Orcamento orcamento = obra.getOrcamento() == null || obra.getOrcamento().signum() <= 0
                ? null
                : new PainelObraResponse.Orcamento(obra.getOrcamento(), mes == null ? gastos.somarPorObra(obraId) : gastos.somarAte(obraId, ate));

        return new PainelObraResponse(obra.getId(), obra.getTitulo(), mes == null ? null : mes.toString(), meses,
                total, quantidade, porPagamento, porCategoria, porFuncionario, reembolsos, orcamento, totaisPorMes,
                historico.resumoPainel(obraId, de, ate, periodoEdicao.situacao(obra)));
    }

    private YearMonth resolverMes(String periodo, List<String> meses, YearMonth atual) {
        if (OBRA_TODA.equals(periodo)) return null;
        if (periodo == null || periodo.isBlank()) {
            if (meses.contains(atual.toString())) return atual;
            return meses.stream().filter(m -> m.compareTo(atual.toString()) <= 0).findFirst()
                    .map(YearMonth::parse).orElse(meses.isEmpty() ? null : YearMonth.parse(meses.get(0)));
        }
        YearMonth mes;
        try {
            mes = YearMonth.parse(periodo.trim());
        } catch (DateTimeParseException e) {
            throw new BadRequest("Período inválido. Use AAAA-MM ou \"obra\".");
        }
        // Um gasto lançado com data adiantada mantém o mês dele acessível.
        if (mes.isAfter(atual) && !meses.contains(mes.toString())) throw new BadRequest("Esse mês ainda não aconteceu.");
        return mes;
    }

    private static List<Fatia> fatias(List<GastoRepository.TotalAgrupado> totais) {
        return totais.stream()
                .map(t -> new Fatia(t.getChave(), t.getTotal(), t.getQuantidade()))
                .sorted(Comparator.comparing(Fatia::valor).reversed()
                        .thenComparing(Fatia::chave, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
    }
}
