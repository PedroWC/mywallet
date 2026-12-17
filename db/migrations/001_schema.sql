-- 001_schema.sql
-- Esquema do app Extrato em PostgreSQL (ADR-13). Consolida o estado final das migrações Oracle 001..007,
-- que ficam no histórico do Git e na tag v-oracle-final (exceção registrada no ADR-13: a base de
-- produção estava vazia quando o Oracle foi removido).
-- Convenções: valores em numeric(14,2); booleanos em boolean; instantes em timestamptz (UTC);
-- datas de negócio em date; competência = primeiro dia do mês; chaves integer GENERATED ALWAYS AS IDENTITY.
-- O PostgreSQL conta caracteres em varchar(n) e guarda '' como texto vazio (no Oracle era NULL).

-- O Oracle tratava '' como NULL, e o NOT NULL recusava texto vazio. No PostgreSQL '' é um valor:
-- os CHECK *_preenchido mantêm a mesma garantia.

CREATE TABLE schema_version (
  versao      integer       NOT NULL,
  descricao   varchar(200)  NOT NULL,
  aplicado_em timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_schema_version PRIMARY KEY (versao)
);

-- ---------------------------------------------------------------- identidade

CREATE TABLE usuario (
  id                 integer GENERATED ALWAYS AS IDENTITY,
  email              varchar(254) NOT NULL,
  nome               varchar(120) NOT NULL,
  senha_hash         varchar(255) NOT NULL,
  papel              varchar(10)  NOT NULL DEFAULT 'USER',
  status             varchar(10)  NOT NULL DEFAULT 'ATIVO',
  dois_fatores_ativo boolean      NOT NULL DEFAULT false,
  segredo_2fa        varchar(255),
  falhas_login       integer      NOT NULL DEFAULT 0,
  bloqueado_ate      timestamptz,
  ultimo_login_em    timestamptz,
  criado_em          timestamptz  NOT NULL DEFAULT now(),
  atualizado_em      timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_usuario PRIMARY KEY (id),
  CONSTRAINT uq_usuario_email UNIQUE (email),
  CONSTRAINT ck_usuario_email_minusculo CHECK (email = lower(email)),
  CONSTRAINT ck_usuario_papel CHECK (papel IN ('ADMIN', 'USER')),
  CONSTRAINT ck_usuario_status CHECK (status IN ('ATIVO', 'BLOQUEADO')),
  CONSTRAINT ck_usuario_email_preenchido CHECK (email <> ''),
  CONSTRAINT ck_usuario_nome_preenchido CHECK (nome <> ''),
  CONSTRAINT ck_usuario_senha_hash_preenchido CHECK (senha_hash <> '')
);

CREATE TABLE convite (
  id          integer GENERATED ALWAYS AS IDENTITY,
  email       varchar(254) NOT NULL,
  papel       varchar(10)  NOT NULL DEFAULT 'USER',
  token_hash  char(64)     NOT NULL,
  expira_em   timestamptz  NOT NULL,
  criado_por  integer,
  criado_em   timestamptz  NOT NULL DEFAULT now(),
  usado_em    timestamptz,
  usuario_id  integer,
  revogado_em timestamptz,
  CONSTRAINT pk_convite PRIMARY KEY (id),
  CONSTRAINT uq_convite_token UNIQUE (token_hash),
  CONSTRAINT fk_convite_criado_por FOREIGN KEY (criado_por) REFERENCES usuario (id) ON DELETE SET NULL,
  CONSTRAINT fk_convite_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE SET NULL,
  CONSTRAINT ck_convite_papel CHECK (papel IN ('ADMIN', 'USER')),
  CONSTRAINT ck_convite_email_minusculo CHECK (email = lower(email)),
  CONSTRAINT ck_convite_email_preenchido CHECK (email <> '')
);
CREATE INDEX ix_convite_email ON convite (email);
CREATE INDEX ix_convite_criado_por ON convite (criado_por);
CREATE INDEX ix_convite_usuario ON convite (usuario_id);

CREATE TABLE refresh_token (
  id          integer GENERATED ALWAYS AS IDENTITY,
  usuario_id  integer      NOT NULL,
  familia_id  varchar(36)  NOT NULL,
  token_hash  char(64)     NOT NULL,
  expira_em   timestamptz  NOT NULL,
  criado_em   timestamptz  NOT NULL DEFAULT now(),
  usado_em    timestamptz,
  revogado_em timestamptz,
  user_agent  varchar(300),
  ip          varchar(45),
  CONSTRAINT pk_refresh_token PRIMARY KEY (id),
  CONSTRAINT uq_refresh_token_hash UNIQUE (token_hash),
  CONSTRAINT fk_refresh_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT ck_refresh_token_familia_id_preenchido CHECK (familia_id <> '')
);
CREATE INDEX ix_refresh_usuario ON refresh_token (usuario_id);
CREATE INDEX ix_refresh_familia ON refresh_token (familia_id);

CREATE TABLE reset_senha_token (
  id         integer GENERATED ALWAYS AS IDENTITY,
  usuario_id integer     NOT NULL,
  token_hash char(64)    NOT NULL,
  expira_em  timestamptz NOT NULL,
  usado_em   timestamptz,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_reset_senha_token PRIMARY KEY (id),
  CONSTRAINT uq_reset_senha_hash UNIQUE (token_hash),
  CONSTRAINT fk_reset_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE
);
CREATE INDEX ix_reset_usuario ON reset_senha_token (usuario_id);

CREATE TABLE auditoria (
  id          integer GENERATED ALWAYS AS IDENTITY,
  ator_id     integer,
  alvo_id     integer,
  acao        varchar(60)  NOT NULL,
  entidade    varchar(60),
  entidade_id integer,
  detalhe     jsonb,
  ip          varchar(45),
  criado_em   timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_auditoria PRIMARY KEY (id),
  CONSTRAINT ck_auditoria_acao_preenchido CHECK (acao <> '')
);
CREATE INDEX ix_auditoria_criado_em ON auditoria (criado_em);
CREATE INDEX ix_auditoria_ator ON auditoria (ator_id);

-- ------------------------------------------------------------------ cadastros

CREATE TABLE parametro_usuario (
  usuario_id                 integer       NOT NULL,
  modo_orcamento             boolean       NOT NULL DEFAULT false,
  pct_necessidades           numeric(5,2)  NOT NULL DEFAULT 50,
  pct_desejos                numeric(5,2)  NOT NULL DEFAULT 30,
  pct_poupanca               numeric(5,2)  NOT NULL DEFAULT 20,
  incluir_terceiros_no_saldo boolean       NOT NULL DEFAULT false,
  tolerancia_dias            integer       NOT NULL DEFAULT 2,
  fuso                       varchar(40)   NOT NULL DEFAULT 'America/Campo_Grande',
  usar_llm                   boolean       NOT NULL DEFAULT false,
  atualizado_em              timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_parametro_usuario PRIMARY KEY (usuario_id),
  CONSTRAINT fk_parametro_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT ck_parametro_pct CHECK (pct_necessidades >= 0 AND pct_desejos >= 0 AND pct_poupanca >= 0
                                     AND pct_necessidades + pct_desejos + pct_poupanca = 100),
  CONSTRAINT ck_parametro_tolerancia CHECK (tolerancia_dias BETWEEN 0 AND 10)
);

CREATE TABLE responsavel (
  id         integer GENERATED ALWAYS AS IDENTITY,
  usuario_id integer      NOT NULL,
  nome       varchar(80)  NOT NULL,
  titular    boolean      NOT NULL DEFAULT false,
  ativo      boolean      NOT NULL DEFAULT true,
  criado_em  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_responsavel PRIMARY KEY (id),
  CONSTRAINT fk_responsavel_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT uq_responsavel_nome UNIQUE (usuario_id, nome),
  CONSTRAINT ck_responsavel_titular_ativo CHECK (NOT titular OR ativo),
  CONSTRAINT ck_responsavel_nome_preenchido CHECK (nome <> '')
);
-- Um único titular por usuário.
CREATE UNIQUE INDEX ux_responsavel_titular ON responsavel (usuario_id) WHERE titular;
-- RN-CAD-03: "Ana" e "ana" são o mesmo nome para o mesmo usuário.
CREATE UNIQUE INDEX ux_responsavel_nome_ci ON responsavel (usuario_id, upper(nome));

CREATE TABLE meio_pagamento (
  id             integer GENERATED ALWAYS AS IDENTITY,
  usuario_id     integer      NOT NULL,
  nome           varchar(80)  NOT NULL,
  tipo           varchar(10)  NOT NULL,
  dia_fechamento integer,
  dia_vencimento integer,
  emissor        varchar(20),
  ativo          boolean      NOT NULL DEFAULT true,
  criado_em      timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_meio_pagamento PRIMARY KEY (id),
  CONSTRAINT fk_meio_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT uq_meio_nome UNIQUE (usuario_id, nome),
  CONSTRAINT ck_meio_tipo CHECK (tipo IN ('CREDITO', 'DEBITO', 'PIX', 'DINHEIRO', 'OUTRO')),
  CONSTRAINT ck_meio_dias CHECK (
    (dia_fechamento IS NULL OR dia_fechamento BETWEEN 1 AND 31) AND
    (dia_vencimento IS NULL OR dia_vencimento BETWEEN 1 AND 31)),
  CONSTRAINT ck_meio_credito CHECK (
    tipo <> 'CREDITO' OR (dia_fechamento IS NOT NULL AND dia_vencimento IS NOT NULL)),
  CONSTRAINT ck_meio_pagamento_nome_preenchido CHECK (nome <> '')
);
CREATE UNIQUE INDEX ux_meio_nome_ci ON meio_pagamento (usuario_id, upper(nome));

CREATE TABLE categoria (
  id              integer GENERATED ALWAYS AS IDENTITY,
  usuario_id      integer      NOT NULL,
  nome            varchar(80)  NOT NULL,
  grupo_orcamento varchar(20),
  ativa           boolean      NOT NULL DEFAULT true,
  criado_em       timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_categoria PRIMARY KEY (id),
  CONSTRAINT fk_categoria_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT uq_categoria_nome UNIQUE (usuario_id, nome),
  CONSTRAINT ck_categoria_grupo CHECK (grupo_orcamento IS NULL
    OR grupo_orcamento IN ('NECESSIDADES', 'DESEJOS', 'POUPANCA_DIVIDAS')),
  CONSTRAINT ck_categoria_nome_preenchido CHECK (nome <> '')
);
CREATE UNIQUE INDEX ux_categoria_nome_ci ON categoria (usuario_id, upper(nome));

-- ------------------------------------------------------------------- lançamentos

CREATE TABLE recorrencia (
  id                 integer GENERATED ALWAYS AS IDENTITY,
  usuario_id         integer       NOT NULL,
  descricao          varchar(120)  NOT NULL,
  estabelecimento    varchar(200)  NOT NULL,
  tipo               varchar(15)   NOT NULL DEFAULT 'DESPESA',
  valor_padrao       numeric(14,2) NOT NULL,
  valor_variavel     boolean       NOT NULL DEFAULT false,
  dia_mes            integer       NOT NULL,
  meio_pagamento_id  integer       NOT NULL,
  responsavel_id     integer       NOT NULL,
  categoria_id       integer,
  ativa              boolean       NOT NULL DEFAULT true,
  inicio_competencia date          NOT NULL,
  fim_competencia    date,
  criado_em          timestamptz   NOT NULL DEFAULT now(),
  atualizado_em      timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_recorrencia PRIMARY KEY (id),
  CONSTRAINT fk_rec_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_rec_meio FOREIGN KEY (meio_pagamento_id) REFERENCES meio_pagamento (id),
  CONSTRAINT fk_rec_responsavel FOREIGN KEY (responsavel_id) REFERENCES responsavel (id),
  CONSTRAINT fk_rec_categoria FOREIGN KEY (categoria_id) REFERENCES categoria (id),
  CONSTRAINT ck_rec_tipo CHECK (tipo IN ('DESPESA', 'RECEITA', 'APORTE_RESERVA')),
  CONSTRAINT ck_rec_valor CHECK (valor_padrao >= 0),
  CONSTRAINT ck_rec_dia CHECK (dia_mes BETWEEN 1 AND 31),
  CONSTRAINT ck_rec_inicio CHECK (extract(day FROM inicio_competencia) = 1),
  CONSTRAINT ck_rec_fim CHECK (fim_competencia IS NULL
    OR (extract(day FROM fim_competencia) = 1 AND fim_competencia >= inicio_competencia)),
  CONSTRAINT ck_recorrencia_descricao_preenchido CHECK (descricao <> ''),
  CONSTRAINT ck_recorrencia_estabelecimento_preenchido CHECK (estabelecimento <> '')
);
CREATE INDEX ix_rec_usuario ON recorrencia (usuario_id, ativa);
CREATE INDEX ix_rec_meio ON recorrencia (meio_pagamento_id);
CREATE INDEX ix_rec_responsavel ON recorrencia (responsavel_id);
CREATE INDEX ix_rec_categoria ON recorrencia (categoria_id);

CREATE TABLE parcelamento (
  id                   integer GENERATED ALWAYS AS IDENTITY,
  usuario_id           integer       NOT NULL,
  descricao            varchar(120)  NOT NULL,
  estabelecimento      varchar(200)  NOT NULL,
  valor_parcela        numeric(14,2) NOT NULL,
  total_parcelas       integer       NOT NULL,
  data_compra          date          NOT NULL,
  primeira_competencia date          NOT NULL,
  meio_pagamento_id    integer       NOT NULL,
  responsavel_id       integer       NOT NULL,
  categoria_id         integer,
  cancelado_em         timestamptz,
  criado_em            timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_parcelamento PRIMARY KEY (id),
  CONSTRAINT fk_parc_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_parc_meio FOREIGN KEY (meio_pagamento_id) REFERENCES meio_pagamento (id),
  CONSTRAINT fk_parc_responsavel FOREIGN KEY (responsavel_id) REFERENCES responsavel (id),
  CONSTRAINT fk_parc_categoria FOREIGN KEY (categoria_id) REFERENCES categoria (id),
  CONSTRAINT ck_parc_valor CHECK (valor_parcela > 0),
  CONSTRAINT ck_parc_total CHECK (total_parcelas BETWEEN 2 AND 120),
  CONSTRAINT ck_parc_competencia CHECK (extract(day FROM primeira_competencia) = 1),
  CONSTRAINT ck_parcelamento_descricao_preenchido CHECK (descricao <> ''),
  CONSTRAINT ck_parcelamento_estabelecimento_preenchido CHECK (estabelecimento <> '')
);
CREATE INDEX ix_parc_usuario ON parcelamento (usuario_id);
CREATE INDEX ix_parc_meio ON parcelamento (meio_pagamento_id);
CREATE INDEX ix_parc_responsavel ON parcelamento (responsavel_id);
CREATE INDEX ix_parc_categoria ON parcelamento (categoria_id);

CREATE TABLE importacao (
  id                integer GENERATED ALWAYS AS IDENTITY,
  usuario_id        integer       NOT NULL,
  tipo              varchar(10)   NOT NULL DEFAULT 'XLSX',
  arquivo_nome      varchar(255)  NOT NULL,
  hash_arquivo      char(64)      NOT NULL,
  status            varchar(10)   NOT NULL,
  linhas_lidas      integer       NOT NULL DEFAULT 0,
  linhas_importadas integer       NOT NULL DEFAULT 0,
  linhas_ignoradas  integer       NOT NULL DEFAULT 0,
  mapeamento        jsonb,
  relatorio         jsonb,
  criado_em         timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_importacao PRIMARY KEY (id),
  CONSTRAINT fk_importacao_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT ck_importacao_tipo CHECK (tipo IN ('XLSX')),
  CONSTRAINT ck_importacao_status CHECK (status IN ('PREVIA', 'CONCLUIDA', 'FALHA')),
  CONSTRAINT ck_importacao_arquivo_nome_preenchido CHECK (arquivo_nome <> '')
);
CREATE INDEX ix_importacao_usuario ON importacao (usuario_id);

CREATE TABLE lancamento (
  id                          integer GENERATED ALWAYS AS IDENTITY,
  usuario_id                  integer       NOT NULL,
  tipo                        varchar(15)   NOT NULL,
  data_lancamento             date          NOT NULL,
  competencia                 date          NOT NULL,
  competencia_manual          boolean       NOT NULL DEFAULT false,
  estabelecimento             varchar(200)  NOT NULL,
  estabelecimento_normalizado varchar(200)  NOT NULL,
  observacao                  varchar(500),
  valor                       numeric(14,2) NOT NULL,
  meio_pagamento_id           integer       NOT NULL,
  responsavel_id              integer       NOT NULL,
  categoria_id                integer,
  pago_com_reserva            boolean       NOT NULL DEFAULT false,
  a_confirmar                 boolean       NOT NULL DEFAULT false,
  conferido                   boolean       NOT NULL DEFAULT false,
  conferido_em                timestamptz,
  recorrencia_id              integer,
  parcelamento_id             integer,
  parcela_numero              integer,
  importacao_id               integer,
  chave_importacao            varchar(64),
  criado_em                   timestamptz   NOT NULL DEFAULT now(),
  atualizado_em               timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_lancamento PRIMARY KEY (id),
  CONSTRAINT fk_lanc_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_lanc_meio FOREIGN KEY (meio_pagamento_id) REFERENCES meio_pagamento (id),
  CONSTRAINT fk_lanc_responsavel FOREIGN KEY (responsavel_id) REFERENCES responsavel (id),
  CONSTRAINT fk_lanc_categoria FOREIGN KEY (categoria_id) REFERENCES categoria (id),
  CONSTRAINT fk_lanc_recorrencia FOREIGN KEY (recorrencia_id) REFERENCES recorrencia (id),
  CONSTRAINT fk_lanc_parcelamento FOREIGN KEY (parcelamento_id) REFERENCES parcelamento (id),
  CONSTRAINT fk_lanc_importacao FOREIGN KEY (importacao_id) REFERENCES importacao (id),
  CONSTRAINT ck_lanc_tipo CHECK (tipo IN ('DESPESA', 'RECEITA', 'ESTORNO', 'APORTE_RESERVA')),
  CONSTRAINT ck_lanc_valor CHECK (valor > 0),
  CONSTRAINT ck_lanc_competencia CHECK (extract(day FROM competencia) = 1),
  CONSTRAINT ck_lanc_reserva CHECK (NOT pago_com_reserva OR tipo = 'DESPESA'),
  CONSTRAINT ck_lanc_parcela CHECK (
    (parcelamento_id IS NULL AND parcela_numero IS NULL) OR
    (parcelamento_id IS NOT NULL AND parcela_numero IS NOT NULL)),
  CONSTRAINT ck_lancamento_estabelecimento_preenchido CHECK (estabelecimento <> ''),
  CONSTRAINT ck_lancamento_estabelecimento_normalizado_preenchido CHECK (estabelecimento_normalizado <> '')
);
CREATE INDEX ix_lanc_usuario_comp ON lancamento (usuario_id, competencia);
CREATE INDEX ix_lanc_usuario_data ON lancamento (usuario_id, data_lancamento);
CREATE INDEX ix_lanc_meio_comp ON lancamento (usuario_id, meio_pagamento_id, competencia);
CREATE INDEX ix_lanc_responsavel ON lancamento (usuario_id, responsavel_id, competencia);
CREATE INDEX ix_lanc_categoria ON lancamento (categoria_id);
CREATE INDEX ix_lanc_estabelecimento ON lancamento (usuario_id, estabelecimento_normalizado);
CREATE INDEX ix_lanc_recorrencia ON lancamento (recorrencia_id);
CREATE INDEX ix_lanc_parcelamento ON lancamento (parcelamento_id);
CREATE INDEX ix_lanc_importacao ON lancamento (importacao_id);
CREATE UNIQUE INDEX ux_lanc_recorrencia_comp ON lancamento (recorrencia_id, competencia)
  WHERE recorrencia_id IS NOT NULL;
CREATE UNIQUE INDEX ux_lanc_parcela ON lancamento (parcelamento_id, parcela_numero)
  WHERE parcelamento_id IS NOT NULL;
CREATE UNIQUE INDEX ux_lanc_chave_importacao ON lancamento (usuario_id, chave_importacao)
  WHERE chave_importacao IS NOT NULL;

CREATE TABLE acerto (
  id             integer GENERATED ALWAYS AS IDENTITY,
  usuario_id     integer       NOT NULL,
  responsavel_id integer       NOT NULL,
  data_acerto    date          NOT NULL,
  valor          numeric(14,2) NOT NULL,
  sentido        varchar(10)   NOT NULL,
  observacao     varchar(300),
  criado_em      timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_acerto PRIMARY KEY (id),
  CONSTRAINT fk_acerto_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_acerto_responsavel FOREIGN KEY (responsavel_id) REFERENCES responsavel (id),
  CONSTRAINT ck_acerto_valor CHECK (valor > 0),
  CONSTRAINT ck_acerto_sentido CHECK (sentido IN ('RECEBIDO', 'PAGO'))
);
CREATE INDEX ix_acerto_responsavel ON acerto (usuario_id, responsavel_id, data_acerto);

-- Meta da reserva: valor_meta preenchido = meta em valor; pct_receita preenchido = percentual inteiro de
-- 1 a 100; os dois nulos = "sem meta" a partir daquela competência (RF-RES-02).
CREATE TABLE meta_mensal (
  id          integer GENERATED ALWAYS AS IDENTITY,
  usuario_id  integer       NOT NULL,
  competencia date          NOT NULL,
  valor_meta  numeric(14,2),
  pct_receita numeric(5,2),
  CONSTRAINT pk_meta_mensal PRIMARY KEY (id),
  CONSTRAINT fk_meta_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT uq_meta_competencia UNIQUE (usuario_id, competencia),
  CONSTRAINT ck_meta_valor CHECK (valor_meta IS NULL OR valor_meta >= 0),
  CONSTRAINT ck_meta_competencia CHECK (extract(day FROM competencia) = 1),
  CONSTRAINT ck_meta_tipo CHECK (valor_meta IS NULL OR pct_receita IS NULL),
  CONSTRAINT ck_meta_pct CHECK (pct_receita IS NULL OR (pct_receita BETWEEN 1 AND 100 AND pct_receita = trunc(pct_receita)))
);

-- ---------------------------------------------------------------------- fatura

CREATE TABLE fatura (
  id                 integer GENERATED ALWAYS AS IDENTITY,
  usuario_id         integer       NOT NULL,
  meio_pagamento_id  integer       NOT NULL,
  competencia        date          NOT NULL,
  data_fechamento    date,
  data_vencimento    date,
  total_fatura       numeric(14,2) NOT NULL,
  status             varchar(15)   NOT NULL DEFAULT 'EM_CONFERENCIA',
  metodo_extracao    varchar(10)   NOT NULL,
  hash_arquivo       char(64)      NOT NULL,
  diferenca_extracao numeric(14,2) NOT NULL DEFAULT 0,
  nota_fechamento    varchar(500),
  importada_em       timestamptz   NOT NULL DEFAULT now(),
  fechada_em         timestamptz,
  CONSTRAINT pk_fatura PRIMARY KEY (id),
  CONSTRAINT fk_fatura_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_fatura_meio FOREIGN KEY (meio_pagamento_id) REFERENCES meio_pagamento (id),
  CONSTRAINT uq_fatura_competencia UNIQUE (usuario_id, meio_pagamento_id, competencia),
  CONSTRAINT uq_fatura_hash UNIQUE (usuario_id, hash_arquivo),
  CONSTRAINT ck_fatura_status CHECK (status IN ('EM_CONFERENCIA', 'FECHADA')),
  CONSTRAINT ck_fatura_metodo CHECK (metodo_extracao IN ('PARSER', 'LLM')),
  CONSTRAINT ck_fatura_competencia CHECK (extract(day FROM competencia) = 1),
  CONSTRAINT ck_fatura_fechamento CHECK (
    (status = 'FECHADA' AND fechada_em IS NOT NULL) OR (status = 'EM_CONFERENCIA'))
);
CREATE INDEX ix_fatura_meio ON fatura (meio_pagamento_id);

CREATE TABLE fatura_item (
  id                    integer GENERATED ALWAYS AS IDENTITY,
  usuario_id            integer       NOT NULL,
  fatura_id             integer       NOT NULL,
  ordem                 integer       NOT NULL,
  data_item             date          NOT NULL,
  descricao_original    varchar(300)  NOT NULL,
  descricao_normalizada varchar(300)  NOT NULL,
  valor                 numeric(14,2) NOT NULL,
  parcela_numero        integer,
  parcela_total         integer,
  categoria_item        varchar(10)   NOT NULL DEFAULT 'COMPRA',
  lancamento_id         integer,
  status                varchar(15)   NOT NULL DEFAULT 'PENDENTE',
  pontuacao             numeric(5,2),
  decisao_usuario       boolean       NOT NULL DEFAULT false,
  nota                  varchar(300),
  CONSTRAINT pk_fatura_item PRIMARY KEY (id),
  CONSTRAINT fk_fi_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_fi_fatura FOREIGN KEY (fatura_id) REFERENCES fatura (id) ON DELETE CASCADE,
  CONSTRAINT fk_fi_lancamento FOREIGN KEY (lancamento_id) REFERENCES lancamento (id) ON DELETE SET NULL,
  CONSTRAINT uq_fi_lancamento UNIQUE (lancamento_id),
  CONSTRAINT uq_fi_ordem UNIQUE (fatura_id, ordem),
  CONSTRAINT ck_fi_categoria CHECK (categoria_item IN ('COMPRA', 'ESTORNO', 'PAGAMENTO', 'ENCARGO', 'ANUIDADE', 'OUTRO')),
  CONSTRAINT ck_fi_status CHECK (status IN ('PENDENTE', 'CONFERIDO', 'PROVAVEL', 'DIVERGENTE', 'SO_NA_FATURA', 'DUPLICADO', 'IGNORADO')),
  CONSTRAINT ck_fi_parcela CHECK (
    (parcela_numero IS NULL AND parcela_total IS NULL) OR
    (parcela_numero IS NOT NULL AND parcela_total IS NOT NULL AND parcela_numero <= parcela_total)),
  CONSTRAINT ck_fatura_item_descricao_original_preenchido CHECK (descricao_original <> ''),
  CONSTRAINT ck_fatura_item_descricao_normalizada_preenchido CHECK (descricao_normalizada <> '')
);
CREATE INDEX ix_fi_fatura_status ON fatura_item (fatura_id, status);
CREATE INDEX ix_fi_usuario_fatura ON fatura_item (usuario_id, fatura_id);

-- ------------------------------------------------------------------ idempotência

-- Chave enviada pelo cliente (por usuário) e hash do corpo, para devolver o mesmo recurso em reenvios
-- e rejeitar a mesma chave com corpo diferente (RNF-21, UC-06 E2, HU-09 #6). Expurgo > 30 dias por criado_em.
CREATE TABLE idempotencia (
  id            integer GENERATED ALWAYS AS IDENTITY,
  usuario_id    integer      NOT NULL,
  chave         varchar(80)  NOT NULL,
  hash_corpo    char(64)     NOT NULL,
  lancamento_id integer,
  acerto_id     integer,
  criado_em     timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_idempotencia PRIMARY KEY (id),
  CONSTRAINT fk_idem_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_idem_lancamento FOREIGN KEY (lancamento_id) REFERENCES lancamento (id) ON DELETE SET NULL,
  CONSTRAINT fk_idem_acerto FOREIGN KEY (acerto_id) REFERENCES acerto (id) ON DELETE SET NULL,
  CONSTRAINT uq_idempotencia_chave UNIQUE (usuario_id, chave),
  CONSTRAINT ck_idempotencia_chave_preenchido CHECK (chave <> '')
);
CREATE INDEX ix_idem_lancamento ON idempotencia (lancamento_id);
CREATE INDEX ix_idem_acerto ON idempotencia (acerto_id);
CREATE INDEX ix_idem_criado_em ON idempotencia (criado_em);

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (1, 'Esquema inicial (PostgreSQL)');
