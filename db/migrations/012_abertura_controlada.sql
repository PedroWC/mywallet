-- 012: T2-O6, abertura controlada (ADR-19, D-12, docs/superpowers/specs/2026-12-20-t2-o6-abertura-controlada-design.md).
-- `configuracao_cadastro` é uma linha só (id = 1): o modo do cadastro público e o teto de contas. Nasce FECHADO.
-- `lista_de_espera` guarda só o e-mail, a versão da política de privacidade aceita e as datas.
-- `cadastro_pendente` é o pedido de cadastro à espera da confirmação do e-mail: a conta só nasce ao confirmar.
-- `aceite_termos` guarda tipo, versão e data de cada aceite, sem IP nem texto (dado mínimo, LGPD).
-- `limite_de_taxa` conta requisições e falhas de login por janela, para valer entre instâncias e sobreviver ao
-- deploy. A chave leva o SHA-256 do IP ou do e-mail:
-- é pseudônimo, não anônimo (um IPv4 pode ser achado por força bruta), e some no expurgo. É UNLOGGED: não escreve no WAL (é gravada a
-- cada requisição); só uma queda do servidor PostgreSQL a esvazia, e o custo é recomeçar as janelas.
-- Só aditiva: a versão anterior da API ignora as tabelas. Contas existentes ficam sem aceite e a tela o pede.
-- Caminho de volta:
--   DROP TABLE limite_de_taxa;
--   DROP TABLE aceite_termos;
--   DROP TABLE cadastro_pendente;
--   DROP TABLE lista_de_espera;
--   DROP TABLE configuracao_cadastro;
--   DELETE FROM schema_version WHERE versao = 12;

CREATE TABLE configuracao_cadastro (
  id               integer      NOT NULL DEFAULT 1,
  modo             varchar(20)  NOT NULL DEFAULT 'FECHADO',
  limite_usuarios  integer,
  atualizado_em    timestamptz  NOT NULL DEFAULT now(),
  atualizado_por   integer,
  CONSTRAINT pk_configuracao_cadastro PRIMARY KEY (id),
  CONSTRAINT fk_configuracao_cadastro_usuario FOREIGN KEY (atualizado_por) REFERENCES usuario (id) ON DELETE SET NULL,
  CONSTRAINT ck_configuracao_cadastro_unica CHECK (id = 1),
  CONSTRAINT ck_configuracao_cadastro_modo CHECK (modo IN ('FECHADO', 'LISTA_DE_ESPERA', 'ABERTO')),
  CONSTRAINT ck_configuracao_cadastro_limite CHECK (limite_usuarios > 0)
);

CREATE TABLE lista_de_espera (
  id             integer GENERATED ALWAYS AS IDENTITY,
  email          varchar(254) NOT NULL,
  aceite_versao  varchar(20)  NOT NULL,
  criado_em      timestamptz  NOT NULL DEFAULT now(),
  liberado_em    timestamptz,
  CONSTRAINT pk_lista_de_espera PRIMARY KEY (id),
  CONSTRAINT uq_lista_de_espera_email UNIQUE (email),
  CONSTRAINT ck_lista_de_espera_email CHECK (email <> '' AND email = lower(email)),
  CONSTRAINT ck_lista_de_espera_aceite CHECK (aceite_versao <> '')
);
CREATE INDEX ix_lista_de_espera_aguardando ON lista_de_espera (criado_em) WHERE liberado_em IS NULL;

CREATE TABLE cadastro_pendente (
  id                  integer GENERATED ALWAYS AS IDENTITY,
  email               varchar(254) NOT NULL,
  nome                varchar(120) NOT NULL,
  senha_hash          varchar(255) NOT NULL,
  token_hash          char(64)     NOT NULL,
  versao_termos       varchar(20)  NOT NULL,
  versao_privacidade  varchar(20)  NOT NULL,
  expira_em           timestamptz  NOT NULL,
  usado_em            timestamptz,
  criado_em           timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_cadastro_pendente PRIMARY KEY (id),
  CONSTRAINT uq_cadastro_pendente_token UNIQUE (token_hash),
  CONSTRAINT ck_cadastro_pendente_email CHECK (email <> '' AND email = lower(email)),
  CONSTRAINT ck_cadastro_pendente_nome CHECK (nome <> ''),
  CONSTRAINT ck_cadastro_pendente_senha CHECK (senha_hash <> '')
);
CREATE INDEX ix_cadastro_pendente_email ON cadastro_pendente (email);
CREATE INDEX ix_cadastro_pendente_expira_em ON cadastro_pendente (expira_em);

CREATE TABLE aceite_termos (
  id          integer GENERATED ALWAYS AS IDENTITY,
  usuario_id  integer      NOT NULL,
  tipo        varchar(15)  NOT NULL,
  versao      varchar(20)  NOT NULL,
  aceito_em   timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_aceite_termos PRIMARY KEY (id),
  -- Serve também às buscas por usuário.
  CONSTRAINT uq_aceite_termos UNIQUE (usuario_id, tipo, versao),
  CONSTRAINT fk_aceite_termos_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT ck_aceite_termos_tipo CHECK (tipo IN ('TERMOS', 'PRIVACIDADE')),
  CONSTRAINT ck_aceite_termos_versao CHECK (versao <> '')
);

CREATE UNLOGGED TABLE limite_de_taxa (
  chave   varchar(100) NOT NULL,
  inicio  timestamptz  NOT NULL,
  total   integer      NOT NULL,
  CONSTRAINT pk_limite_de_taxa PRIMARY KEY (chave),
  CONSTRAINT ck_limite_de_taxa_chave CHECK (chave <> ''),
  CONSTRAINT ck_limite_de_taxa_total CHECK (total > 0)
);

INSERT INTO configuracao_cadastro (id, modo) VALUES (1, 'FECHADO');

INSERT INTO schema_version (versao, descricao) VALUES (12, 'cadastro público controlado, termos e limite de taxa em banco');
