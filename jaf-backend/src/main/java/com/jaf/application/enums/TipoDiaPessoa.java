package com.jaf.application.enums;

/** Situação de uma pessoa em um dia, vista no controle de presença por pessoa. */
public enum TipoDiaPessoa {
    /** Trabalhou em uma obra (uma diária). */
    TRABALHO,
    ATESTADO,
    FOLGA,
    /** Falta registrada em uma obra. */
    FALTA,
    /** Dia útil passado, pessoa alocada e sem registro. */
    PENDENTE,
    FIM_DE_SEMANA,
    NAO_ALOCADO,
    FUTURO
}
