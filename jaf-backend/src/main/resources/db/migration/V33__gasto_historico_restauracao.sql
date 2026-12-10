-- Restaurar uma versão antiga do gasto vira uma nova entrada do histórico (nada é apagado),
-- apontando para a entrada cuja versão foi restaurada.
ALTER TABLE gasto_historico DROP CONSTRAINT ck_gasto_historico_tipo;
ALTER TABLE gasto_historico ADD CONSTRAINT ck_gasto_historico_tipo CHECK (tipo IN ('CRIACAO', 'EDICAO', 'RESTAURACAO'));
ALTER TABLE gasto_historico ADD COLUMN restaurado_de BIGINT REFERENCES gasto_historico(id) ON DELETE SET NULL;
