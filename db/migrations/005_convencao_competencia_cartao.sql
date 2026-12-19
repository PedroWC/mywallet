-- 005: convenção de competência da fatura de cartão, por usuário (RN-LAN-03).
-- FIM_CICLO = a fatura é do mês em que fecha (regra anterior); INICIO_CICLO = do mês em que o ciclo começa
-- (fecha dia 2: de 03/12 a 02/01 é "dezembro"). Só aditiva: a versão anterior da API ignora a coluna.
-- Não recalcula lançamentos já gravados; a regra vale ao criar, ao mudar data ou meio e ao gerar fixos/parcelas.
-- Caminho de volta: ALTER TABLE parametro_usuario DROP COLUMN convencao_competencia;

ALTER TABLE parametro_usuario
  ADD COLUMN convencao_competencia varchar(12) NOT NULL DEFAULT 'INICIO_CICLO',
  ADD CONSTRAINT ck_parametro_convencao_competencia CHECK (convencao_competencia IN ('FIM_CICLO', 'INICIO_CICLO'));

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (5, 'Convenção de competência do cartão (parametro_usuario)');
