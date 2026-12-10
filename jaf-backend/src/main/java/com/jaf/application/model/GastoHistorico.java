package com.jaf.application.model;

import jakarta.persistence.*;

import java.time.LocalDateTime;

/** Uma linha do histórico de um gasto: a criação ou uma edição, com quem fez e as alterações em JSON. */
@Entity
@Table(name = "gasto_historico")
public class GastoHistorico {
    public static final String CRIACAO = "CRIACAO";
    public static final String EDICAO = "EDICAO";
    public static final String RESTAURACAO = "RESTAURACAO";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "gasto_id", nullable = false)
    private Gasto gasto;

    @Column(nullable = false, length = 20)
    private String tipo;

    @Column(name = "usuario_id")
    private Long usuarioId;

    @Column(name = "usuario_nome", nullable = false)
    private String usuarioNome;

    // Sem @Lob: no PostgreSQL o Hibernate mapearia String @Lob para oid, não TEXT.
    @Column(nullable = false, columnDefinition = "TEXT")
    private String alteracoes = "[]";

    @Column(name = "criado_em", nullable = false)
    private LocalDateTime criadoEm;

    /** Nas restaurações, a entrada cuja versão foi restaurada. */
    @Column(name = "restaurado_de")
    private Long restauradoDe;

    @PrePersist
    void onCreate() {
        if (criadoEm == null) criadoEm = LocalDateTime.now();
    }

    public Long getId() { return id; }
    public Gasto getGasto() { return gasto; }
    public void setGasto(Gasto gasto) { this.gasto = gasto; }
    public String getTipo() { return tipo; }
    public void setTipo(String tipo) { this.tipo = tipo; }
    public Long getUsuarioId() { return usuarioId; }
    public void setUsuarioId(Long usuarioId) { this.usuarioId = usuarioId; }
    public String getUsuarioNome() { return usuarioNome; }
    public void setUsuarioNome(String usuarioNome) { this.usuarioNome = usuarioNome; }
    public String getAlteracoes() { return alteracoes; }
    public void setAlteracoes(String alteracoes) { this.alteracoes = alteracoes; }
    public Long getRestauradoDe() { return restauradoDe; }
    public void setRestauradoDe(Long restauradoDe) { this.restauradoDe = restauradoDe; }
    public LocalDateTime getCriadoEm() { return criadoEm; }
    public void setCriadoEm(LocalDateTime criadoEm) { this.criadoEm = criadoEm; }
}
