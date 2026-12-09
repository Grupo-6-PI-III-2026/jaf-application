-- Dias sem obra no controle de presença por pessoa: atestado (conta diária) e folga (não conta).
-- Um registro por pessoa e dia, como na planilha de ponto: o dia de trabalho em obra continua na tabela presenca.
CREATE TABLE dia_especial (
    id BIGSERIAL PRIMARY KEY,
    funcionario_id BIGINT NOT NULL REFERENCES funcionario(id) ON DELETE CASCADE,
    data DATE NOT NULL,
    tipo VARCHAR(20) NOT NULL,
    criado_em TIMESTAMP NOT NULL DEFAULT now(),
    criado_por BIGINT REFERENCES funcionario(id) ON DELETE SET NULL,
    CONSTRAINT ck_dia_especial_tipo CHECK (tipo IN ('ATESTADO', 'FOLGA')),
    CONSTRAINT uk_dia_especial_func_data UNIQUE (funcionario_id, data)
);
