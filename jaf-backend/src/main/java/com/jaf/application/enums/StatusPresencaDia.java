package com.jaf.application.enums;

/** Situação de um colaborador em um dia do quadro de presença. */
public enum StatusPresencaDia {
    PRESENTE,
    AUSENTE,
    /** Dia útil passado, colaborador alocado e sem registro: precisa de atenção. */
    PENDENTE,
    /** Sábado ou domingo sem registro: não conta como pendência, mas pode ser registrado. */
    FIM_DE_SEMANA,
    NAO_ALOCADO,
    FUTURO,
    /** Sem registro nesta obra porque a pessoa foi registrada como presente em outra obra no dia. */
    OUTRA_OBRA,
    /** Folga ou atestado lançado no controle por pessoa: não é pendência desta obra. */
    FOLGA,
    ATESTADO
}
