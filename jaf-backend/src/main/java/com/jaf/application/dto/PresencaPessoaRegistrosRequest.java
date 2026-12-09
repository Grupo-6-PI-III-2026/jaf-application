package com.jaf.application.dto;

import com.jaf.application.enums.TipoRegistroDia;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.List;

/**
 * Define onde uma pessoa esteve em um ou mais dias. Cada dia substitui o que havia nele (um local por dia).
 * Operação idempotente e atômica: ou grava tudo, ou nada.
 */
public record PresencaPessoaRegistrosRequest(
        @NotEmpty(message = "Informe ao menos um dia.")
        @Size(max = 93, message = "Envie no máximo 93 dias por vez.")
        List<@Valid @NotNull Item> registros) {

    public record Item(
            @NotNull(message = "A data é obrigatória") LocalDate data,
            @NotNull(message = "O tipo do dia é obrigatório") TipoRegistroDia tipo,
            /** Obrigatório quando o tipo é TRABALHO. */
            Long obraId) {
    }
}
