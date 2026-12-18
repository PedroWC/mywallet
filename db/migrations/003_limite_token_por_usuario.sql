-- 003: ajuste individual dos limites do token de API (RN-USR-13, ADR-15).
-- Só aditiva: NULL = usa o padrão do papel (USER 20/min e 300/dia; ADMIN 100/min e 1000/dia).
-- A versão anterior da API ignora as colunas. Caminho de volta:
--   ALTER TABLE usuario DROP COLUMN limite_token_minuto, DROP COLUMN limite_token_dia;

ALTER TABLE usuario
  ADD COLUMN limite_token_minuto integer,
  ADD COLUMN limite_token_dia    integer,
  ADD CONSTRAINT ck_usuario_limite_token_minuto CHECK (limite_token_minuto IS NULL OR limite_token_minuto BETWEEN 1 AND 10000),
  ADD CONSTRAINT ck_usuario_limite_token_dia    CHECK (limite_token_dia IS NULL OR limite_token_dia BETWEEN 1 AND 1000000);

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (3, 'Limite do token de API por usuário');
