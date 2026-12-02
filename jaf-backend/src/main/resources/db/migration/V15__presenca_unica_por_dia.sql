-- Um colaborador tem no máximo um registro de presença por obra e dia.
-- Antes não havia restrição no banco: cliques simultâneos podiam gerar duplicatas.
-- Mantém o registro mais recente (maior id) de cada combinação e remove os demais.
DELETE FROM presenca
WHERE id IN (
    SELECT antigo.id
    FROM presenca antigo
    JOIN presenca recente
      ON recente.funcionario_id = antigo.funcionario_id
     AND recente.obra_id = antigo.obra_id
     AND recente.data = antigo.data
     AND recente.id > antigo.id
);

ALTER TABLE presenca
    ADD CONSTRAINT uk_presenca_funcionario_obra_data UNIQUE (funcionario_id, obra_id, data);
