package com.jaf.application.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;

/** Define o status (presente/ausente) de um ou mais colaboradores em um dia. Operação idempotente. */
public record PresencaDiaRequest(
        @NotEmpty(message = "Informe ao menos um colaborador.") List<@Valid @NotNull Item> registros) {

    public record Item(
            @NotNull(message = "O ID do funcionário é obrigatório") Long funcionarioId,
            @NotNull(message = "O status de presença é obrigatório") Boolean presente) {
    }
}
