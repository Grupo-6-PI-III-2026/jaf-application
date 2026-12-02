package com.jaf.application.armazenamento;

import java.time.Duration;

public interface ArmazenamentoArquivos {

    void salvar(String chave, byte[] conteudo, String contentType);

    /** Conteúdo de um arquivo já armazenado (ex.: a imagem lida pelo OCR que vira nota fiscal). */
    byte[] ler(String chave);

    /** URL temporária de leitura; o arquivo nunca fica público de forma permanente. */
    String gerarUrl(String chave, Duration validade);

    void remover(String chave);
}
