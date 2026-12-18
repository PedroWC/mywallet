-- 002: credencial de API para agente externo e origem do lançamento.
-- Plano: .claude/plano/token-api-agente.md (CA-01..CA-18); ADR-15.
-- Só aditiva: a versão anterior da API ignora a tabela e a coluna (origem tem DEFAULT).
-- Caminho de volta em emergência: UPDATE token_api SET revogado_em = now() WHERE revogado_em IS NULL;

-- ------------------------------------------------------------------ token_api

-- Token opaco "ext_..." guardado só como SHA-256 (RNF-03). O claro aparece uma única vez, na criação.
CREATE TABLE token_api (
  id            integer GENERATED ALWAYS AS IDENTITY,
  usuario_id    integer       NOT NULL,
  nome          varchar(60)   NOT NULL,
  prefixo       varchar(12)   NOT NULL,
  token_hash    char(64)      NOT NULL,
  escopos       varchar(30)[] NOT NULL,
  expira_em     timestamptz   NOT NULL,
  revogado_em   timestamptz,
  ultimo_uso_em timestamptz,
  criado_em     timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_token_api PRIMARY KEY (id),
  CONSTRAINT uq_token_api_hash UNIQUE (token_hash),
  CONSTRAINT fk_token_api_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT ck_token_api_nome_preenchido CHECK (nome <> ''),
  CONSTRAINT ck_token_api_prefixo_preenchido CHECK (prefixo <> ''),
  CONSTRAINT ck_token_api_escopos CHECK (cardinality(escopos) > 0)
);
CREATE INDEX ix_token_api_usuario ON token_api (usuario_id);

-- ---------------------------------------------------------- lancamento.origem

-- APP = digitado no app; AGENTE = criado por token de API (permite filtrar e revisar).
ALTER TABLE lancamento
  ADD COLUMN origem varchar(10) NOT NULL DEFAULT 'APP',
  ADD CONSTRAINT ck_lanc_origem CHECK (origem IN ('APP', 'AGENTE'));

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (2, 'Token de API e origem do lançamento');
