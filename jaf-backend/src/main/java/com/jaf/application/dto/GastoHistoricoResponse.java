package com.jaf.application.dto;

import java.time.LocalDateTime;
import java.util.List;

/** Uma entrada do histórico: criação ou edição de um gasto, por quem e quando. */
public record GastoHistoricoResponse(
        Long id,
        Long gastoId,
        /** Descrição atual do gasto (é o que o usuário reconhece na lista). */
        String gastoDescricao,
        String tipo,
        Long usuarioId,
        String usuarioNome,
        LocalDateTime criadoEm,
        List<Alteracao> alteracoes,
        /** Só nas restaurações: de qual versão o gasto foi restaurado. */
        VersaoRestaurada restauradoDe,
        /** Número da versão que esta entrada criou: 1 é o gasto como foi lançado. */
        int versao,
        /** Até quando esta versão valeu (a próxima entrada); {@code null} = é a versão atual do gasto. */
        LocalDateTime vigenteAte) {

    /** {@code campo} é uma chave estável (valor, dtGasto...); {@code rotulo} já vem em português. */
    public record Alteracao(String campo, String rotulo, String antes, String depois, Long antesId, Long depoisId) {
    }

    public record VersaoRestaurada(Long id, String usuarioNome, LocalDateTime criadoEm, int versao) {
    }

    /** Lista limitada: {@code truncado} indica que existem entradas mais antigas que não vieram. */
    public record Lista(List<GastoHistoricoResponse> itens, boolean truncado) {
    }

    public record Editor(Long id, String nome) {
    }
}
