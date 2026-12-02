package com.jaf.application.dto;

import com.jaf.application.enums.StatusPresencaDia;

import java.time.LocalDate;
import java.util.List;

/**
 * Quadro de presença de uma obra em um período: uma linha por colaborador, uma célula por dia.
 * Inclui quem esteve alocado em algum dia do período e quem tem registro nele (mesmo se desalocado depois).
 */
public record PresencaResumoDto(LocalDate from, LocalDate to, LocalDate hoje, List<Colaborador> colaboradores) {

    public record Colaborador(
            Long funcionarioId,
            String funcionarioNome,
            String funcionarioCargo,
            List<Dia> dias) {
    }

    /** {@code presencaId} só existe quando o status é PRESENTE ou AUSENTE. */
    public record Dia(LocalDate data, StatusPresencaDia status, Long presencaId) {
    }
}
