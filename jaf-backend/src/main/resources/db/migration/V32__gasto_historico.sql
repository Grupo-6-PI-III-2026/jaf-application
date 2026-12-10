-- Histórico de edições dos gastos: quem mudou, quando e o que mudou (campo, valor antes e depois).
-- O nome de quem editou fica gravado junto: o registro continua legível mesmo se o usuário for removido depois.
CREATE TABLE gasto_historico (
    id BIGSERIAL PRIMARY KEY,
    gasto_id BIGINT NOT NULL REFERENCES gasto(id) ON DELETE CASCADE,
    tipo VARCHAR(20) NOT NULL,
    usuario_id BIGINT REFERENCES funcionario(id) ON DELETE SET NULL,
    usuario_nome VARCHAR(255) NOT NULL,
    alteracoes TEXT NOT NULL DEFAULT '[]',
    criado_em TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT ck_gasto_historico_tipo CHECK (tipo IN ('CRIACAO', 'EDICAO'))
);

CREATE INDEX idx_gasto_historico_gasto ON gasto_historico (gasto_id, criado_em DESC);
CREATE INDEX idx_gasto_historico_usuario ON gasto_historico (usuario_id);
