package com.jaf.application.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Pattern;

public class FuncionarioPerfilUpdateDto {
    @NotBlank(message = "Nome nao pode ser vazio!")
    @Size(min = 3, max = 100, message = "Nome deve ter entre 3 e 100 caracteres!")
    @Pattern(regexp = "^[\\p{L}][\\p{L}\\s'.\\-]+$", message = "Nome contém caracteres inválidos")
    private String nome;

    @NotBlank(message = "E-mail nao deve ser vazio!")
    @Email(message = "E-mail invalido!")
    @Size(max = 100, message = "E-mail deve ter no máximo 100 caracteres")
    private String email;

    // Avatar padrão (/assets/Geral/avatar-*.svg), vazio para remover, ou a URL temporária da foto já enviada
    // (só significa "manter a foto"; nunca é gravada). URLs pré-assinadas do S3 passam de 1 KB.
    // A regra fica no FuncionarioService.atualizarPerfil.
    @Size(max = 4096, message = "Foto URL deve ter no maximo 4096 caracteres")
    private String fotoUrl;

    public String getNome() {
        return nome;
    }

    public void setNome(String nome) {
        this.nome = nome;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getFotoUrl() {
        return fotoUrl;
    }

    public void setFotoUrl(String fotoUrl) {
        this.fotoUrl = fotoUrl;
    }
}
