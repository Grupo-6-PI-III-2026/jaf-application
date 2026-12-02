-- Rode UMA vez, antes de subir esta versão, somente em bancos que já rodaram a main com
-- V14 "armazenamento arquivos" e V15 "presenca unica por dia".
--
-- Por quê: a branch de correções também tem V14 e V15 (com outro conteúdo). Sem este ajuste o Flyway
-- recusa subir ("migration description/checksum mismatch"). As colunas e a constraint criadas pelas
-- migrations antigas continuam no banco: a V30 e a V31 já contam com elas (IF NOT EXISTS / DROP IF EXISTS).
--
-- Exemplo (Docker local):
--   docker exec -i jaf-db sh -c 'psql -U "$POSTGRES_USER" -d jaf_db' < deploy/ajuste-flyway-bancos-da-main.sql
BEGIN;
DELETE FROM flyway_schema_history WHERE version = '14' AND description = 'armazenamento arquivos';
DELETE FROM flyway_schema_history WHERE version = '15' AND description = 'presenca unica por dia';
COMMIT;
