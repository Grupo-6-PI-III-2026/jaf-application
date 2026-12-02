-- Um gasto pode ter várias notas fiscais, mas cada nota pertence a um único gasto:
-- o mesmo arquivo (sha256) não pode estar em dois gastos. A V21 só impedia a repetição no mesmo gasto.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM nota_fiscal GROUP BY sha256 HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'O mesmo arquivo de nota fiscal está anexado a mais de um gasto; resolva manualmente antes da V31';
    END IF;

    -- Bancos que rodaram a versão antiga da main guardavam uma nota por gasto em gasto.nota_fiscal_chave.
    -- Essas notas não têm hash nem tamanho, então não dá para migrá-las automaticamente para nota_fiscal.
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = current_schema() AND table_name = 'gasto' AND column_name = 'nota_fiscal_chave') THEN
        IF EXISTS (SELECT 1 FROM gasto WHERE nota_fiscal_chave IS NOT NULL) THEN
            RAISE EXCEPTION 'Há notas em gasto.nota_fiscal_chave (versão antiga da main); reanexe-as pela tela de gastos antes da V31';
        END IF;
        ALTER TABLE gasto DROP COLUMN nota_fiscal_chave;
    END IF;
END $$;

DROP INDEX IF EXISTS uk_nota_fiscal_gasto_sha;
CREATE UNIQUE INDEX uk_nota_fiscal_sha256 ON nota_fiscal (sha256);

-- A V15 antiga da main criou esta constraint; a V16 já garante a mesma regra (uk_presenca_func_obra_data).
ALTER TABLE presenca DROP CONSTRAINT IF EXISTS uk_presenca_funcionario_obra_data;
