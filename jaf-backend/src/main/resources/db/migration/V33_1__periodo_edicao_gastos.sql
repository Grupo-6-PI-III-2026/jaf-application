-- Período em que a equipe pode editar, restaurar e excluir os gastos da obra (datas inclusivas).
-- Nulo = sem limite. O administrador pode alterar gastos mesmo fora do período.
-- Numerada 33.1 para ficar antes da V34 (presença por pessoa), que depende das migrations desta funcionalidade.
ALTER TABLE obra ADD COLUMN edicao_gastos_inicio DATE;
ALTER TABLE obra ADD COLUMN edicao_gastos_fim DATE;
ALTER TABLE obra ADD CONSTRAINT ck_obra_periodo_edicao_gastos
    CHECK (edicao_gastos_inicio IS NULL OR edicao_gastos_fim IS NULL OR edicao_gastos_inicio <= edicao_gastos_fim);
