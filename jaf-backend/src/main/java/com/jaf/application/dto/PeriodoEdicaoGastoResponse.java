package com.jaf.application.dto;

import java.time.LocalDate;

/**
 * Período em que a equipe pode editar, restaurar e excluir gastos da obra. Sem início e sem fim, não há limite.
 *
 * @param aberto     se hoje (fuso de São Paulo) está dentro do período
 * @param hoje       data usada na conta, para a tela não depender do relógio do navegador
 */
public record PeriodoEdicaoGastoResponse(LocalDate inicio, LocalDate fim, boolean aberto, boolean definido, LocalDate hoje) {

    /** Corpo do PUT: datas inclusivas; as duas nulas removem o limite. */
    public record Request(LocalDate inicio, LocalDate fim) {}
}
