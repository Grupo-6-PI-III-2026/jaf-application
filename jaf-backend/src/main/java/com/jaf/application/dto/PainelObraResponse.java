package com.jaf.application.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Fechamento de uma obra num mês (ou na obra toda). Os valores vêm somados do banco;
 * percentuais, nomes das formas de pagamento e situação do reembolso ficam com o frontend.
 *
 * @param periodo    mês exibido ("AAAA-MM") ou {@code null} para a obra toda
 * @param meses      meses que tiveram gasto, do mais recente ao mais antigo (os únicos que podem ser escolhidos)
 * @param orcamento  {@code null} quando a obra não tem orçamento; {@code usado} soma a obra até o fim do período
 */
public record PainelObraResponse(
        Long obraId,
        String obraTitulo,
        String periodo,
        List<String> meses,
        BigDecimal total,
        long quantidade,
        List<Fatia> porPagamento,
        List<Fatia> porCategoria,
        List<FatiaFuncionario> porFuncionario,
        List<ReembolsoFuncionario> reembolsos,
        Orcamento orcamento,
        List<TotalMes> totaisPorMes,
        Edicoes edicoes) {

    /**
     * Edições nos gastos com data no período. {@code diferencaValor} é quanto o total mudou por causa delas
     * (positivo: aumentou). {@code recentes}: as últimas, da mais nova para a mais antiga.
     */
    public record Edicoes(long gastosEditados, long quantidade, BigDecimal diferencaValor, List<EdicaoRecente> recentes,
                          PeriodoEdicaoGastoResponse periodoEdicao) {}

    /** {@code campos}: rótulos do que mudou ("Valor", "Data"...); {@code versao}: a versão que a edição criou. */
    public record EdicaoRecente(Long id, Long gastoId, String gastoDescricao, String tipo, String usuarioNome,
                                LocalDateTime criadoEm, List<String> campos, int versao) {}

    /** {@code chave} é o valor gravado (ex.: "PIX" ou o nome da categoria); {@code null} vira "Sem informação" na tela. */
    public record Fatia(String chave, BigDecimal valor, long quantidade) {}

    public record FatiaFuncionario(Long funcionarioId, String nome, BigDecimal valor, long quantidade) {}

    /** Gastos que o funcionário pagou do próprio bolso: total, já reembolsado (sem estornos) e o que falta. */
    public record ReembolsoFuncionario(Long funcionarioId, String nome, BigDecimal valor, BigDecimal pago, BigDecimal falta) {}

    public record Orcamento(BigDecimal valor, BigDecimal usado) {}

    public record TotalMes(String mes, BigDecimal valor) {}
}
