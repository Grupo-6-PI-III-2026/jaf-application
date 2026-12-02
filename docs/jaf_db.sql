-- ============================================================
--  JAF Application — Script completo do banco de dados
--  Gerado em: 2026-10-08
--  Equivalente ao estado final de todas as migrations Flyway
--  (V1 a V10)
-- ============================================================

-- ----------------------------------------
-- Banco de dados
-- ----------------------------------------
CREATE DATABASE IF NOT EXISTS jaf_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE jaf_db;

SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------
-- Tabelas
-- ----------------------------------------

CREATE TABLE IF NOT EXISTS funcionario (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    nome         VARCHAR(255),
    email        VARCHAR(255),
    senha        VARCHAR(255),
    cargo_global VARCHAR(50),
    foto_url     VARCHAR(512) NULL
);

CREATE TABLE IF NOT EXISTS obra (
    id                   BIGINT AUTO_INCREMENT PRIMARY KEY,
    titulo               VARCHAR(255),
    orcamento            VARCHAR(255),
    status               VARCHAR(255),
    dt_inicio            DATE,
    dt_termino_previsto  DATE
);

CREATE TABLE IF NOT EXISTS alocacao_obra (
    id             BIGINT AUTO_INCREMENT PRIMARY KEY,
    cargo          VARCHAR(50),
    funcionario_id BIGINT,
    obra_id        BIGINT,
    CONSTRAINT fk_alocacao_funcionario FOREIGN KEY (funcionario_id) REFERENCES funcionario(id),
    CONSTRAINT fk_alocacao_obra        FOREIGN KEY (obra_id)        REFERENCES obra(id)
);

CREATE TABLE IF NOT EXISTS gasto (
    id                   BIGINT AUTO_INCREMENT PRIMARY KEY,
    descricao            VARCHAR(255),
    categoria            VARCHAR(255),
    metodo_pagamento     VARCHAR(255),
    etapa                VARCHAR(255),
    valor                DECIMAL(19, 2),
    dt_gasto             DATE,
    reembolso_concluido  BOOLEAN DEFAULT NULL,
    funcionario_id       BIGINT,
    obra_id              BIGINT,
    CONSTRAINT fk_gasto_funcionario FOREIGN KEY (funcionario_id) REFERENCES funcionario(id),
    CONSTRAINT fk_gasto_obra        FOREIGN KEY (obra_id)        REFERENCES obra(id)
);

CREATE TABLE IF NOT EXISTS presenca (
    id             BIGINT AUTO_INCREMENT PRIMARY KEY,
    funcionario_id BIGINT,
    obra_id        BIGINT,
    data           DATE,
    presente       BOOLEAN,
    horario_entrada TIME,
    horario_saida   TIME,
    CONSTRAINT fk_presenca_funcionario FOREIGN KEY (funcionario_id) REFERENCES funcionario(id),
    CONSTRAINT fk_presenca_obra        FOREIGN KEY (obra_id)        REFERENCES obra(id)
);

CREATE TABLE IF NOT EXISTS relatorio (
    id             BIGINT AUTO_INCREMENT PRIMARY KEY,
    titulo         VARCHAR(255),
    dt_emissao     DATE,
    funcionario_id BIGINT,
    CONSTRAINT fk_relatorio_funcionario FOREIGN KEY (funcionario_id) REFERENCES funcionario(id)
);

CREATE TABLE IF NOT EXISTS cargo_permissao (
    id        BIGINT AUTO_INCREMENT PRIMARY KEY,
    cargo     VARCHAR(50) NOT NULL,
    permissao VARCHAR(50) NOT NULL,
    CONSTRAINT uk_cargo_permissao UNIQUE (cargo, permissao)
);

CREATE TABLE IF NOT EXISTS funcionario_permissao (
    id             BIGINT AUTO_INCREMENT PRIMARY KEY,
    funcionario_id BIGINT       NOT NULL,
    permissao      VARCHAR(50)  NOT NULL,
    CONSTRAINT uk_funcionario_permissao         UNIQUE (funcionario_id, permissao),
    CONSTRAINT fk_funcionario_permissao_func    FOREIGN KEY (funcionario_id) REFERENCES funcionario(id)
);

-- ----------------------------------------
-- Funcionários
-- Senha padrão de todos: "" (bcrypt)
-- ----------------------------------------
INSERT INTO funcionario (nome, email, senha, cargo_global) VALUES
('Administrador',  'admin@gmail.com',            '$2a$10$yPsrDB3hR4NRGdCKaTxrz.CNjwgz2LjEZnUMw9ttY00GHSDfhLcdW', 'ADMIN'),
('Rafael Pereira', 'rafael.pereira@jaf.com',     '$2a$10$yPsrDB3hR4NRGdCKaTxrz.CNjwgz2LjEZnUMw9ttY00GHSDfhLcdW', 'RESPONSAVEL_ADMINISTRATIVO'),
('Gabriel Junior', 'gabriel.junior@jaf.com',     '$2a$10$yPsrDB3hR4NRGdCKaTxrz.CNjwgz2LjEZnUMw9ttY00GHSDfhLcdW', 'ENGENHEIRO'),
('Ana Souza',      'ana.souza@jaf.com',          '$2a$10$yPsrDB3hR4NRGdCKaTxrz.CNjwgz2LjEZnUMw9ttY00GHSDfhLcdW', 'ENGENHEIRO'),
('Isac Newton',    'isac.newton@jaf.com',        '$2a$10$yPsrDB3hR4NRGdCKaTxrz.CNjwgz2LjEZnUMw9ttY00GHSDfhLcdW', 'ENGENHEIRO');

-- ----------------------------------------
-- Obras
-- ----------------------------------------
INSERT INTO obra (titulo, orcamento, status, dt_inicio, dt_termino_previsto) VALUES
('Obra Alphaville', '65000', 'EM_ANDAMENTO', '2026-01-01', '2026-06-01'),
('Obra Osasco',     '25000', 'EM_ANDAMENTO', '2026-02-15', '2026-08-15');

-- ----------------------------------------
-- Alocações
-- ----------------------------------------
INSERT INTO alocacao_obra (funcionario_id, obra_id, cargo) VALUES
(2, 1, 'MESTRE_DE_OBRAS'),
(3, 1, 'ENGENHEIRO'),
(4, 1, 'ARQUITETO'),
(2, 2, 'ENGENHEIRO'),
(5, 2, 'PEDREIRO');

-- ----------------------------------------
-- Gastos — estado final (após normalização V6 + V7)
-- ----------------------------------------

-- Obra Alphaville — gastos originais (categorias e etapas normalizadas)
INSERT INTO gasto (descricao, categoria, metodo_pagamento, etapa, valor, dt_gasto, funcionario_id, obra_id) VALUES
('Pagamento mão de obra',  'Alvenaria',    'Débito',  'ETAPA 1', 1000.00, '2026-01-12', 2, 1),
('Silicone e acabamentos', 'Alvenaria',    'Débito',  'ETAPA 1',  450.00, '2026-01-10', 2, 1),
('Compra de insumos',      'Alvenaria',    'Débito',  'ETAPA 1', 2300.00, '2026-01-08', 3, 1),
('Material elétrico',      'Equipamentos', 'Crédito', 'ETAPA 2', 1850.00, '2026-01-20', 3, 1),
('Piso cerâmico',          'Pintura',      'Débito',  'ETAPA 2', 3200.00, '2026-02-05', 2, 1);

-- Obra Osasco — gastos originais (categorias e etapas normalizadas)
INSERT INTO gasto (descricao, categoria, metodo_pagamento, etapa, valor, dt_gasto, funcionario_id, obra_id) VALUES
('Fundação e estrutura',   'Alvenaria',    'Débito',  'ETAPA 1', 5500.00, '2026-02-20', 3, 2),
('Material hidráulico',    'Equipamentos', 'Débito',  'ETAPA 2', 2100.00, '2026-03-05', 2, 2),
('Tinta e pintura',        'Pintura',      'Crédito', 'ETAPA 2', 1200.00, '2026-03-15', 5, 2);

-- Reembolsos — Obra Alphaville
INSERT INTO gasto (descricao, categoria, metodo_pagamento, etapa, valor, dt_gasto, funcionario_id, obra_id, reembolso_concluido) VALUES
('Reembolso material extra', 'Alvenaria',    'REEMBOLSO', 'ETAPA 1', 1200.00, '2026-01-15', 2, 1, false),
('Reembolso ferramentas',    'Equipamentos', 'REEMBOLSO', 'ETAPA 1',  800.00, '2026-02-10', 3, 1, true),
('Reembolso transporte',     'Mão de Obra',  'REEMBOLSO', 'ETAPA 2',  650.00, '2026-02-25', 4, 1, false),
('Reembolso EPI',            'Mão de Obra',  'REEMBOLSO', 'ETAPA 2',  450.00, '2026-03-05', 3, 1, true);

-- Custos extras — gráfico de linha mensal (Obra Alphaville)
INSERT INTO gasto (descricao, categoria, metodo_pagamento, etapa, valor, dt_gasto, funcionario_id, obra_id) VALUES
('Reparo imprevisto estrutural', 'Custos extras', 'Débito',  'ETAPA 1', 3200.00, '2026-01-20', 2, 1),
('Material adicional urgente',   'Custos extras', 'Crédito', 'ETAPA 1', 1800.00, '2026-02-12', 3, 1),
('Ajuste de planta',             'Custos extras', 'Débito',  'ETAPA 2', 2500.00, '2026-03-08', 4, 1),
('Correção elétrica imprevista', 'Custos extras', 'Débito',  'ETAPA 2', 1100.00, '2026-04-15', 2, 1),
('Reforço de laje',              'Custos extras', 'Crédito', 'ETAPA 1', 4200.00, '2026-05-03', 3, 1),
('Troca de tubulação',           'Custos extras', 'Débito',  'ETAPA 2',  950.00, '2026-06-10', 4, 1);

-- Gastos regulares adicionais
INSERT INTO gasto (descricao, categoria, metodo_pagamento, etapa, valor, dt_gasto, funcionario_id, obra_id) VALUES
('Demolição de paredes internas', 'Demolição',    'Débito',  'ETAPA 1', 8500.00, '2026-01-25', 2, 1),
('Mão de obra estrutura',         'Mão de Obra',  'Débito',  'ETAPA 1', 7200.00, '2026-02-05', 3, 1),
('Pintura externa completa',      'Pintura',      'Crédito', 'ETAPA 2', 4800.00, '2026-03-20', 4, 1),
('Locação de equipamentos',       'Equipamentos', 'Débito',  'ETAPA 1', 3100.00, '2026-02-28', 2, 1),
('Reforço de fundação',           'Alvenaria',    'Débito',  'ETAPA 1', 5500.00, '2026-01-30', 3, 1);

-- ----------------------------------------
-- Permissões por cargo
-- ----------------------------------------

-- ADMIN — todas as permissões
INSERT INTO cargo_permissao (cargo, permissao) VALUES
('ADMIN', 'CRIAR_OBRA'),
('ADMIN', 'EDITAR_OBRA'),
('ADMIN', 'DELETAR_OBRA'),
('ADMIN', 'VISUALIZAR_OBRA'),
('ADMIN', 'CRIAR_FUNCIONARIO'),
('ADMIN', 'EDITAR_FUNCIONARIO'),
('ADMIN', 'DELETAR_FUNCIONARIO'),
('ADMIN', 'VISUALIZAR_FUNCIONARIOS'),
('ADMIN', 'CRIAR_GASTO'),
('ADMIN', 'EDITAR_GASTO'),
('ADMIN', 'DELETAR_GASTO'),
('ADMIN', 'VISUALIZAR_GASTOS'),
('ADMIN', 'CRIAR_ALOCACAO'),
('ADMIN', 'EDITAR_ALOCACAO'),
('ADMIN', 'DELETAR_ALOCACAO'),
('ADMIN', 'VISUALIZAR_ALOCACOES'),
('ADMIN', 'GERAR_RELATORIO'),
('ADMIN', 'VISUALIZAR_RELATORIO'),
('ADMIN', 'REGISTRAR_PRESENCA'),
('ADMIN', 'EDITAR_PRESENCA'),
('ADMIN', 'DELETAR_PRESENCA'),
('ADMIN', 'VISUALIZAR_PRESENCAS');

-- RESPONSAVEL_ADMINISTRATIVO
INSERT INTO cargo_permissao (cargo, permissao) VALUES
('RESPONSAVEL_ADMINISTRATIVO', 'CRIAR_OBRA'),
('RESPONSAVEL_ADMINISTRATIVO', 'EDITAR_OBRA'),
('RESPONSAVEL_ADMINISTRATIVO', 'VISUALIZAR_OBRA'),
('RESPONSAVEL_ADMINISTRATIVO', 'CRIAR_FUNCIONARIO'),
('RESPONSAVEL_ADMINISTRATIVO', 'EDITAR_FUNCIONARIO'),
('RESPONSAVEL_ADMINISTRATIVO', 'VISUALIZAR_FUNCIONARIOS'),
('RESPONSAVEL_ADMINISTRATIVO', 'CRIAR_GASTO'),
('RESPONSAVEL_ADMINISTRATIVO', 'EDITAR_GASTO'),
('RESPONSAVEL_ADMINISTRATIVO', 'VISUALIZAR_GASTOS'),
('RESPONSAVEL_ADMINISTRATIVO', 'CRIAR_ALOCACAO'),
('RESPONSAVEL_ADMINISTRATIVO', 'EDITAR_ALOCACAO'),
('RESPONSAVEL_ADMINISTRATIVO', 'DELETAR_ALOCACAO'),
('RESPONSAVEL_ADMINISTRATIVO', 'VISUALIZAR_ALOCACOES'),
('RESPONSAVEL_ADMINISTRATIVO', 'GERAR_RELATORIO'),
('RESPONSAVEL_ADMINISTRATIVO', 'VISUALIZAR_RELATORIO'),
('RESPONSAVEL_ADMINISTRATIVO', 'REGISTRAR_PRESENCA'),
('RESPONSAVEL_ADMINISTRATIVO', 'EDITAR_PRESENCA'),
('RESPONSAVEL_ADMINISTRATIVO', 'DELETAR_PRESENCA'),
('RESPONSAVEL_ADMINISTRATIVO', 'VISUALIZAR_PRESENCAS');

-- ENGENHEIRO
INSERT INTO cargo_permissao (cargo, permissao) VALUES
('ENGENHEIRO', 'VISUALIZAR_OBRA'),
('ENGENHEIRO', 'CRIAR_GASTO'),
('ENGENHEIRO', 'EDITAR_GASTO'),
('ENGENHEIRO', 'VISUALIZAR_GASTOS'),
('ENGENHEIRO', 'VISUALIZAR_ALOCACOES'),
('ENGENHEIRO', 'VISUALIZAR_RELATORIO'),
('ENGENHEIRO', 'VISUALIZAR_PRESENCAS'),
('ENGENHEIRO', 'REGISTRAR_PRESENCA'),
('ENGENHEIRO', 'EDITAR_PRESENCA');

-- GESTOR_OBRA
INSERT INTO cargo_permissao (cargo, permissao) VALUES
('GESTOR_OBRA', 'CRIAR_OBRA'),
('GESTOR_OBRA', 'EDITAR_OBRA'),
('GESTOR_OBRA', 'VISUALIZAR_OBRA'),
('GESTOR_OBRA', 'VISUALIZAR_FUNCIONARIOS'),
('GESTOR_OBRA', 'CRIAR_GASTO'),
('GESTOR_OBRA', 'EDITAR_GASTO'),
('GESTOR_OBRA', 'VISUALIZAR_GASTOS'),
('GESTOR_OBRA', 'CRIAR_ALOCACAO'),
('GESTOR_OBRA', 'EDITAR_ALOCACAO'),
('GESTOR_OBRA', 'VISUALIZAR_ALOCACOES'),
('GESTOR_OBRA', 'GERAR_RELATORIO'),
('GESTOR_OBRA', 'VISUALIZAR_RELATORIO'),
('GESTOR_OBRA', 'REGISTRAR_PRESENCA'),
('GESTOR_OBRA', 'EDITAR_PRESENCA'),
('GESTOR_OBRA', 'DELETAR_PRESENCA'),
('GESTOR_OBRA', 'VISUALIZAR_PRESENCAS');

-- OPERADOR_LANCAMENTO
INSERT INTO cargo_permissao (cargo, permissao) VALUES
('OPERADOR_LANCAMENTO', 'VISUALIZAR_OBRA'),
('OPERADOR_LANCAMENTO', 'CRIAR_GASTO'),
('OPERADOR_LANCAMENTO', 'EDITAR_GASTO'),
('OPERADOR_LANCAMENTO', 'VISUALIZAR_GASTOS'),
('OPERADOR_LANCAMENTO', 'VISUALIZAR_ALOCACOES'),
('OPERADOR_LANCAMENTO', 'VISUALIZAR_RELATORIO'),
('OPERADOR_LANCAMENTO', 'VISUALIZAR_PRESENCAS');

-- MESTRE_DE_OBRAS
INSERT INTO cargo_permissao (cargo, permissao) VALUES
('MESTRE_DE_OBRAS', 'VISUALIZAR_OBRA'),
('MESTRE_DE_OBRAS', 'CRIAR_GASTO'),
('MESTRE_DE_OBRAS', 'EDITAR_GASTO'),
('MESTRE_DE_OBRAS', 'VISUALIZAR_GASTOS'),
('MESTRE_DE_OBRAS', 'VISUALIZAR_ALOCACOES'),
('MESTRE_DE_OBRAS', 'VISUALIZAR_PRESENCAS'),
('MESTRE_DE_OBRAS', 'REGISTRAR_PRESENCA'),
('MESTRE_DE_OBRAS', 'EDITAR_PRESENCA');

-- ARQUITETO
INSERT INTO cargo_permissao (cargo, permissao) VALUES
('ARQUITETO', 'VISUALIZAR_OBRA'),
('ARQUITETO', 'CRIAR_OBRA'),
('ARQUITETO', 'EDITAR_OBRA'),
('ARQUITETO', 'VISUALIZAR_FUNCIONARIOS'),
('ARQUITETO', 'CRIAR_GASTO'),
('ARQUITETO', 'EDITAR_GASTO'),
('ARQUITETO', 'VISUALIZAR_GASTOS'),
('ARQUITETO', 'CRIAR_ALOCACAO'),
('ARQUITETO', 'EDITAR_ALOCACAO'),
('ARQUITETO', 'VISUALIZAR_ALOCACOES'),
('ARQUITETO', 'VISUALIZAR_RELATORIO'),
('ARQUITETO', 'GERAR_RELATORIO'),
('ARQUITETO', 'VISUALIZAR_PRESENCAS'),
('ARQUITETO', 'REGISTRAR_PRESENCA'),
('ARQUITETO', 'EDITAR_PRESENCA');

-- PEDREIRO
INSERT INTO cargo_permissao (cargo, permissao) VALUES
('PEDREIRO', 'VISUALIZAR_OBRA'),
('PEDREIRO', 'VISUALIZAR_ALOCACOES'),
('PEDREIRO', 'VISUALIZAR_PRESENCAS'),
('PEDREIRO', 'REGISTRAR_PRESENCA');

-- PINTOR
INSERT INTO cargo_permissao (cargo, permissao) VALUES
('PINTOR', 'VISUALIZAR_OBRA'),
('PINTOR', 'VISUALIZAR_ALOCACOES'),
('PINTOR', 'VISUALIZAR_PRESENCAS'),
('PINTOR', 'REGISTRAR_PRESENCA');

-- MARCENEIRO
INSERT INTO cargo_permissao (cargo, permissao) VALUES
('MARCENEIRO', 'VISUALIZAR_OBRA'),
('MARCENEIRO', 'VISUALIZAR_ALOCACOES'),
('MARCENEIRO', 'VISUALIZAR_PRESENCAS'),
('MARCENEIRO', 'REGISTRAR_PRESENCA');

-- GESSEIRO
INSERT INTO cargo_permissao (cargo, permissao) VALUES
('GESSEIRO', 'VISUALIZAR_OBRA'),
('GESSEIRO', 'VISUALIZAR_ALOCACOES'),
('GESSEIRO', 'VISUALIZAR_PRESENCAS'),
('GESSEIRO', 'REGISTRAR_PRESENCA');

SET FOREIGN_KEY_CHECKS = 1;
