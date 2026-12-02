package com.jaf.application.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.List;

/**
 * Define presente/ausente de colaboradores em um ou mais dias (uma célula, um dia inteiro ou um mês).
 * Operação idempotente e atômica: ou grava tudo, ou nada.
 */
public record PresencaRegistrosRequest(
        @NotEmpty(message = "Informe ao menos um registro.")
        @Size(max = 5000, message = "Envie no máximo 5000 registros por vez.")
        List<@Valid @NotNull Item> registros) {

    public record Item(
            @NotNull(message = "A data é obrigatória") LocalDate data,
            @NotNull(message = "O ID do funcionário é obrigatório") Long funcionarioId,
            @NotNull(message = "O status de presença é obrigatório") Boolean presente) {
    }
}
