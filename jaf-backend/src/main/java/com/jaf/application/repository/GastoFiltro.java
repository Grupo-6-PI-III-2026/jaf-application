package com.jaf.application.repository;

import com.jaf.application.enums.StatusReembolso;
import com.jaf.application.model.Gasto;
import com.jaf.application.model.GastoHistorico;
import com.jaf.application.model.PagamentoReembolso;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Set;

public final class GastoFiltro {
    private GastoFiltro() {}

    private static final String COM_ACENTO = "áàâãäéèêëíìîïóòôõöúùûüçñ";
    private static final String SEM_ACENTO = "aaaaaeeeeiiiiooooouuuucn";

    /** Minúsculas e sem acentos, para a busca ignorar "é" x "e". */
    static String semAcento(String texto) {
        String minusculo = texto.toLowerCase(java.util.Locale.ROOT);
        StringBuilder sb = new StringBuilder(minusculo.length());
        for (char c : minusculo.toCharArray()) {
            int i = COM_ACENTO.indexOf(c);
            sb.append(i >= 0 ? SEM_ACENTO.charAt(i) : c);
        }
        return sb.toString();
    }

    private static jakarta.persistence.criteria.Expression<String> normalizado(
            jakarta.persistence.criteria.CriteriaBuilder cb, jakarta.persistence.criteria.Expression<String> campo) {
        return cb.function("translate", String.class, cb.lower(campo), cb.literal(COM_ACENTO), cb.literal(SEM_ACENTO));
    }

    /** Busca livre (sem diferenciar maiúsculas nem acentos) em descrição, categoria, método, etapa e nome de quem lançou. */
    public static Specification<Gasto> busca(String termo) {
        return (root, query, cb) -> {
            if (termo == null || termo.isBlank()) return cb.conjunction();
            String escapado = semAcento(termo.trim())
                    .replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
            String padrao = "%" + escapado + "%";
            var funcionario = root.join("funcionario", jakarta.persistence.criteria.JoinType.LEFT);
            return cb.or(
                    cb.like(normalizado(cb, root.<String>get("descricao")), padrao, '\\'),
                    cb.like(normalizado(cb, root.<String>get("categoria")), padrao, '\\'),
                    cb.like(normalizado(cb, root.<String>get("metodoPagamento")), padrao, '\\'),
                    cb.like(normalizado(cb, root.<String>get("etapa")), padrao, '\\'),
                    cb.like(normalizado(cb, funcionario.<String>get("nome")), padrao, '\\'));
        };
    }
    /** Gastos com ao menos uma edição (ou restauração) registrada no histórico; a criação não conta. */
    public static Specification<Gasto> editados() {
        return (root, query, cb) -> {
            var edicao = query.subquery(Long.class);
            var entrada = edicao.from(GastoHistorico.class);
            edicao.select(entrada.get("id")).where(
                    cb.equal(entrada.get("gasto").get("id"), root.get("id")),
                    cb.notEqual(entrada.get("tipo"), GastoHistorico.CRIACAO));
            return cb.exists(edicao);
        };
    }

    public static Specification<Gasto> criar(Set<Long> obrasPermitidas, Long obraId, Long funcionarioId,
            String categoria, String metodo, StatusReembolso status,
            java.time.LocalDate from, java.time.LocalDate to) {
        return (root, query, cb) -> {
            var filtros = new ArrayList<Predicate>();
            if (obrasPermitidas != null) filtros.add(obrasPermitidas.isEmpty() ? cb.disjunction() : root.get("obra").get("id").in(obrasPermitidas));
            if (obraId != null) filtros.add(cb.equal(root.get("obra").get("id"), obraId));
            if (funcionarioId != null) filtros.add(cb.equal(root.get("funcionario").get("id"), funcionarioId));
            if (categoria != null && !categoria.isBlank()) filtros.add(cb.equal(root.get("categoria"), categoria));
            if (metodo != null && !metodo.isBlank()) {
                if ("REEMBOLSO".equalsIgnoreCase(metodo.trim())) {
                    filtros.add(cb.isTrue(root.get("reembolsavel")));
                } else {
                    filtros.add(cb.equal(root.get("metodoPagamento"), metodo.trim().toUpperCase(java.util.Locale.ROOT)));
                }
            }
            if (from != null) filtros.add(cb.greaterThanOrEqualTo(root.get("dtGasto"), from));
            if (to != null) filtros.add(cb.lessThanOrEqualTo(root.get("dtGasto"), to));
            if (status != null) {
                filtros.add(cb.isTrue(root.get("reembolsavel")));
                var soma = query.subquery(BigDecimal.class);
                var pagamento = soma.from(PagamentoReembolso.class);
                soma.select(cb.coalesce(cb.sum(pagamento.<BigDecimal>get("valor")), BigDecimal.ZERO));
                soma.where(cb.and(
                        cb.equal(pagamento.get("gasto").get("id"), root.get("id")),
                        cb.isNull(pagamento.get("canceladoEm"))));
                filtros.add(switch (status) {
                    case PENDENTE -> cb.equal(soma, BigDecimal.ZERO);
                    case PARCIAL -> cb.and(cb.greaterThan(soma, BigDecimal.ZERO), cb.lessThan(soma, root.<BigDecimal>get("valor")));
                    case PAGO -> cb.greaterThanOrEqualTo(soma, root.<BigDecimal>get("valor"));
                });
            }
            return cb.and(filtros.toArray(Predicate[]::new));
        };
    }
}