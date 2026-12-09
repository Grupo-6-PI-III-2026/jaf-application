package com.jaf.application.dto;

import com.jaf.application.enums.TipoDiaPessoa;

import java.time.LocalDate;
import java.util.List;

/**
 * Mês (ou período) de uma pessoa, como a planilha de ponto: para cada dia, onde ela esteve, e o total de diárias.
 * {@code obras} são as obras em que ela tem alocação e que quem consulta pode escolher ao lançar um dia.
 */
public record PresencaPessoaDto(LocalDate from, LocalDate to, LocalDate hoje, Pessoa funcionario,
                                List<ObraAlocada> obras, List<Dia> dias, Resumo resumo) {

    public record Pessoa(Long id, String nome, String cargo) {
    }

    /** Uma alocação da pessoa (a mesma obra pode aparecer em mais de um período). */
    public record ObraAlocada(Long id, String titulo, LocalDate dtInicio, LocalDate dtFim) {
    }

    /** {@code editavel} é falso quando o registro é de uma obra que quem consulta não gerencia. */
    public record Dia(LocalDate data, TipoDiaPessoa tipo, Long obraId, String obraTitulo, boolean editavel, int diaria) {
    }

    public record PorObra(Long obraId, String obraTitulo, int diarias) {
    }

    public record Resumo(int diarias, int atestados, int folgas, int faltas, int pendentes, List<PorObra> porObra) {
    }

    public record PessoaDisponivel(Long id, String nome, String cargo) {
    }
}
