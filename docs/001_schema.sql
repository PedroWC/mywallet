-- 001_schema.sql
-- Esquema inicial do app Extrato. Oracle 19c ou superior (inclui Free/XE).
-- Convenções: valores em NUMBER(14,2); booleanos em NUMBER(1); instantes em TIMESTAMP WITH TIME ZONE;
-- datas de negócio em DATE; competência = primeiro dia do mês.

CREATE TABLE schema_version (
  versao      NUMBER(6)                       NOT NULL,
  descricao   VARCHAR2(200)                   NOT NULL,
  aplicado_em TIMESTAMP WITH TIME ZONE        DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_schema_version PRIMARY KEY (versao)
);

-- ---------------------------------------------------------------- identidade

CREATE TABLE usuario (
  id                 NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  email              VARCHAR2(254)                NOT NULL,
  nome               VARCHAR2(120)                NOT NULL,
  senha_hash         VARCHAR2(255)                NOT NULL,
  papel              VARCHAR2(10)  DEFAULT 'USER'  NOT NULL,
  status             VARCHAR2(10)  DEFAULT 'ATIVO' NOT NULL,
  dois_fatores_ativo NUMBER(1)     DEFAULT 0       NOT NULL,
  segredo_2fa        VARCHAR2(255),
  falhas_login       NUMBER(3)     DEFAULT 0       NOT NULL,
  bloqueado_ate      TIMESTAMP WITH TIME ZONE,
  ultimo_login_em    TIMESTAMP WITH TIME ZONE,
  criado_em          TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_em      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_usuario PRIMARY KEY (id),
  CONSTRAINT uq_usuario_email UNIQUE (email),
  CONSTRAINT ck_usuario_email_minusculo CHECK (email = LOWER(email)),
  CONSTRAINT ck_usuario_papel CHECK (papel IN ('ADMIN', 'USER')),
  CONSTRAINT ck_usuario_status CHECK (status IN ('ATIVO', 'BLOQUEADO')),
  CONSTRAINT ck_usuario_2fa CHECK (dois_fatores_ativo IN (0, 1))
);

CREATE TABLE convite (
  id         NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  email      VARCHAR2(254)                NOT NULL,
  papel      VARCHAR2(10) DEFAULT 'USER'  NOT NULL,
  token_hash CHAR(64)                     NOT NULL,
  expira_em  TIMESTAMP WITH TIME ZONE     NOT NULL,
  criado_por NUMBER                       NOT NULL,
  criado_em  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  usado_em   TIMESTAMP WITH TIME ZONE,
  usuario_id NUMBER,
  revogado_em TIMESTAMP WITH TIME ZONE,
  CONSTRAINT pk_convite PRIMARY KEY (id),
  CONSTRAINT uq_convite_token UNIQUE (token_hash),
  CONSTRAINT fk_convite_criado_por FOREIGN KEY (criado_por) REFERENCES usuario (id),
  CONSTRAINT fk_convite_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE SET NULL,
  CONSTRAINT ck_convite_papel CHECK (papel IN ('ADMIN', 'USER')),
  CONSTRAINT ck_convite_email_minusculo CHECK (email = LOWER(email))
);
CREATE INDEX ix_convite_email ON convite (email);

CREATE TABLE refresh_token (
  id          NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id  NUMBER                   NOT NULL,
  familia_id  VARCHAR2(36)             NOT NULL,
  token_hash  CHAR(64)                 NOT NULL,
  expira_em   TIMESTAMP WITH TIME ZONE NOT NULL,
  criado_em   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  usado_em    TIMESTAMP WITH TIME ZONE,
  revogado_em TIMESTAMP WITH TIME ZONE,
  user_agent  VARCHAR2(300),
  ip          VARCHAR2(45),
  CONSTRAINT pk_refresh_token PRIMARY KEY (id),
  CONSTRAINT uq_refresh_token_hash UNIQUE (token_hash),
  CONSTRAINT fk_refresh_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE
);
CREATE INDEX ix_refresh_usuario ON refresh_token (usuario_id);
CREATE INDEX ix_refresh_familia ON refresh_token (familia_id);

CREATE TABLE reset_senha_token (
  id         NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id NUMBER                   NOT NULL,
  token_hash CHAR(64)                 NOT NULL,
  expira_em  TIMESTAMP WITH TIME ZONE NOT NULL,
  usado_em   TIMESTAMP WITH TIME ZONE,
  criado_em  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_reset_senha_token PRIMARY KEY (id),
  CONSTRAINT uq_reset_senha_hash UNIQUE (token_hash),
  CONSTRAINT fk_reset_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE
);
CREATE INDEX ix_reset_usuario ON reset_senha_token (usuario_id);

CREATE TABLE auditoria (
  id         NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  ator_id    NUMBER,
  alvo_id    NUMBER,
  acao       VARCHAR2(60)             NOT NULL,
  entidade   VARCHAR2(60),
  entidade_id NUMBER,
  detalhe    CLOB,
  ip         VARCHAR2(45),
  criado_em  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_auditoria PRIMARY KEY (id),
  CONSTRAINT ck_auditoria_detalhe CHECK (detalhe IS JSON)
);
CREATE INDEX ix_auditoria_criado_em ON auditoria (criado_em);
CREATE INDEX ix_auditoria_ator ON auditoria (ator_id);

-- ------------------------------------------------------------------ cadastros

CREATE TABLE parametro_usuario (
  usuario_id                 NUMBER                     NOT NULL,
  modo_orcamento             NUMBER(1)     DEFAULT 0     NOT NULL,
  pct_necessidades           NUMBER(5,2)   DEFAULT 50    NOT NULL,
  pct_desejos                NUMBER(5,2)   DEFAULT 30    NOT NULL,
  pct_poupanca               NUMBER(5,2)   DEFAULT 20    NOT NULL,
  incluir_terceiros_no_saldo NUMBER(1)     DEFAULT 0     NOT NULL,
  tolerancia_dias            NUMBER(2)     DEFAULT 2     NOT NULL,
  pct_meta_reserva           NUMBER(5,2),
  fuso                       VARCHAR2(40)  DEFAULT 'America/Campo_Grande' NOT NULL,
  usar_llm                   NUMBER(1)     DEFAULT 0     NOT NULL,
  atualizado_em              TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_parametro_usuario PRIMARY KEY (usuario_id),
  CONSTRAINT fk_parametro_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT ck_parametro_flags CHECK (modo_orcamento IN (0, 1) AND incluir_terceiros_no_saldo IN (0, 1) AND usar_llm IN (0, 1)),
  CONSTRAINT ck_parametro_pct CHECK (pct_necessidades >= 0 AND pct_desejos >= 0 AND pct_poupanca >= 0
                                     AND pct_necessidades + pct_desejos + pct_poupanca = 100),
  CONSTRAINT ck_parametro_tolerancia CHECK (tolerancia_dias BETWEEN 0 AND 10),
  CONSTRAINT ck_parametro_meta CHECK (pct_meta_reserva IS NULL OR pct_meta_reserva BETWEEN 0 AND 100)
);

CREATE TABLE responsavel (
  id         NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id NUMBER                    NOT NULL,
  nome       VARCHAR2(80)              NOT NULL,
  titular    NUMBER(1) DEFAULT 0       NOT NULL,
  ativo      NUMBER(1) DEFAULT 1       NOT NULL,
  criado_em  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_responsavel PRIMARY KEY (id),
  CONSTRAINT fk_responsavel_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT uq_responsavel_nome UNIQUE (usuario_id, nome),
  CONSTRAINT ck_responsavel_flags CHECK (titular IN (0, 1) AND ativo IN (0, 1)),
  CONSTRAINT ck_responsavel_titular_ativo CHECK (titular = 0 OR ativo = 1)
);
CREATE UNIQUE INDEX ux_responsavel_titular
  ON responsavel (CASE WHEN titular = 1 THEN usuario_id END);

CREATE TABLE meio_pagamento (
  id             NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id     NUMBER                    NOT NULL,
  nome           VARCHAR2(80)              NOT NULL,
  tipo           VARCHAR2(10)              NOT NULL,
  dia_fechamento NUMBER(2),
  dia_vencimento NUMBER(2),
  emissor        VARCHAR2(20),
  ativo          NUMBER(1) DEFAULT 1       NOT NULL,
  criado_em      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_meio_pagamento PRIMARY KEY (id),
  CONSTRAINT fk_meio_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT uq_meio_nome UNIQUE (usuario_id, nome),
  CONSTRAINT ck_meio_tipo CHECK (tipo IN ('CREDITO', 'DEBITO', 'PIX', 'DINHEIRO', 'OUTRO')),
  CONSTRAINT ck_meio_ativo CHECK (ativo IN (0, 1)),
  CONSTRAINT ck_meio_dias CHECK (
    (dia_fechamento IS NULL OR dia_fechamento BETWEEN 1 AND 31) AND
    (dia_vencimento IS NULL OR dia_vencimento BETWEEN 1 AND 31)),
  CONSTRAINT ck_meio_credito CHECK (
    tipo <> 'CREDITO' OR (dia_fechamento IS NOT NULL AND dia_vencimento IS NOT NULL))
);

CREATE TABLE categoria (
  id               NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id       NUMBER                    NOT NULL,
  nome             VARCHAR2(80)              NOT NULL,
  grupo_orcamento  VARCHAR2(20),
  ativa            NUMBER(1) DEFAULT 1       NOT NULL,
  criado_em        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_categoria PRIMARY KEY (id),
  CONSTRAINT fk_categoria_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT uq_categoria_nome UNIQUE (usuario_id, nome),
  CONSTRAINT ck_categoria_grupo CHECK (grupo_orcamento IS NULL
    OR grupo_orcamento IN ('NECESSIDADES', 'DESEJOS', 'POUPANCA_DIVIDAS')),
  CONSTRAINT ck_categoria_ativa CHECK (ativa IN (0, 1))
);

-- ------------------------------------------------------------------- lançamentos

CREATE TABLE recorrencia (
  id                 NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id         NUMBER                    NOT NULL,
  descricao          VARCHAR2(120)             NOT NULL,
  estabelecimento    VARCHAR2(200)             NOT NULL,
  tipo               VARCHAR2(15) DEFAULT 'DESPESA' NOT NULL,
  valor_padrao       NUMBER(14,2)              NOT NULL,
  valor_variavel     NUMBER(1)    DEFAULT 0    NOT NULL,
  dia_mes            NUMBER(2)                 NOT NULL,
  meio_pagamento_id  NUMBER                    NOT NULL,
  responsavel_id     NUMBER                    NOT NULL,
  categoria_id       NUMBER,
  ativa              NUMBER(1)    DEFAULT 1    NOT NULL,
  inicio_competencia DATE                      NOT NULL,
  fim_competencia    DATE,
  criado_em          TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_em      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_recorrencia PRIMARY KEY (id),
  CONSTRAINT fk_rec_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_rec_meio FOREIGN KEY (meio_pagamento_id) REFERENCES meio_pagamento (id),
  CONSTRAINT fk_rec_responsavel FOREIGN KEY (responsavel_id) REFERENCES responsavel (id),
  CONSTRAINT fk_rec_categoria FOREIGN KEY (categoria_id) REFERENCES categoria (id),
  CONSTRAINT ck_rec_tipo CHECK (tipo IN ('DESPESA', 'RECEITA', 'APORTE_RESERVA')),
  CONSTRAINT ck_rec_valor CHECK (valor_padrao >= 0),
  CONSTRAINT ck_rec_flags CHECK (valor_variavel IN (0, 1) AND ativa IN (0, 1)),
  CONSTRAINT ck_rec_dia CHECK (dia_mes BETWEEN 1 AND 31),
  CONSTRAINT ck_rec_inicio CHECK (inicio_competencia = TRUNC(inicio_competencia, 'MM')),
  CONSTRAINT ck_rec_fim CHECK (fim_competencia IS NULL
    OR (fim_competencia = TRUNC(fim_competencia, 'MM') AND fim_competencia >= inicio_competencia))
);
CREATE INDEX ix_rec_usuario ON recorrencia (usuario_id, ativa);
CREATE INDEX ix_rec_meio ON recorrencia (meio_pagamento_id);
CREATE INDEX ix_rec_responsavel ON recorrencia (responsavel_id);
CREATE INDEX ix_rec_categoria ON recorrencia (categoria_id);

CREATE TABLE parcelamento (
  id                   NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id           NUMBER                    NOT NULL,
  descricao            VARCHAR2(120)             NOT NULL,
  estabelecimento      VARCHAR2(200)             NOT NULL,
  valor_parcela        NUMBER(14,2)              NOT NULL,
  total_parcelas       NUMBER(3)                 NOT NULL,
  data_compra          DATE                      NOT NULL,
  primeira_competencia DATE                      NOT NULL,
  meio_pagamento_id    NUMBER                    NOT NULL,
  responsavel_id       NUMBER                    NOT NULL,
  categoria_id         NUMBER,
  cancelado_em         TIMESTAMP WITH TIME ZONE,
  criado_em            TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_parcelamento PRIMARY KEY (id),
  CONSTRAINT fk_parc_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_parc_meio FOREIGN KEY (meio_pagamento_id) REFERENCES meio_pagamento (id),
  CONSTRAINT fk_parc_responsavel FOREIGN KEY (responsavel_id) REFERENCES responsavel (id),
  CONSTRAINT fk_parc_categoria FOREIGN KEY (categoria_id) REFERENCES categoria (id),
  CONSTRAINT ck_parc_valor CHECK (valor_parcela > 0),
  CONSTRAINT ck_parc_total CHECK (total_parcelas BETWEEN 2 AND 120),
  CONSTRAINT ck_parc_competencia CHECK (primeira_competencia = TRUNC(primeira_competencia, 'MM'))
);
CREATE INDEX ix_parc_usuario ON parcelamento (usuario_id);
CREATE INDEX ix_parc_meio ON parcelamento (meio_pagamento_id);
CREATE INDEX ix_parc_responsavel ON parcelamento (responsavel_id);
CREATE INDEX ix_parc_categoria ON parcelamento (categoria_id);

CREATE TABLE importacao (
  id                 NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id         NUMBER                    NOT NULL,
  tipo               VARCHAR2(10) DEFAULT 'XLSX' NOT NULL,
  arquivo_nome       VARCHAR2(255)             NOT NULL,
  hash_arquivo       CHAR(64)                  NOT NULL,
  status             VARCHAR2(10)              NOT NULL,
  linhas_lidas       NUMBER(8) DEFAULT 0       NOT NULL,
  linhas_importadas  NUMBER(8) DEFAULT 0       NOT NULL,
  linhas_ignoradas   NUMBER(8) DEFAULT 0       NOT NULL,
  mapeamento         CLOB,
  relatorio          CLOB,
  criado_em          TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_importacao PRIMARY KEY (id),
  CONSTRAINT fk_importacao_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT ck_importacao_tipo CHECK (tipo IN ('XLSX')),
  CONSTRAINT ck_importacao_status CHECK (status IN ('PREVIA', 'CONCLUIDA', 'FALHA')),
  CONSTRAINT ck_importacao_mapeamento CHECK (mapeamento IS NULL OR mapeamento IS JSON),
  CONSTRAINT ck_importacao_relatorio CHECK (relatorio IS NULL OR relatorio IS JSON)
);
CREATE INDEX ix_importacao_usuario ON importacao (usuario_id);

CREATE TABLE lancamento (
  id                 NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id         NUMBER                    NOT NULL,
  tipo               VARCHAR2(15)              NOT NULL,
  data_lancamento    DATE                      NOT NULL,
  competencia        DATE                      NOT NULL,
  competencia_manual NUMBER(1) DEFAULT 0       NOT NULL,
  estabelecimento    VARCHAR2(200)             NOT NULL,
  estabelecimento_normalizado VARCHAR2(200)    NOT NULL,
  observacao         VARCHAR2(500),
  valor              NUMBER(14,2)              NOT NULL,
  meio_pagamento_id  NUMBER                    NOT NULL,
  responsavel_id     NUMBER                    NOT NULL,
  categoria_id       NUMBER,
  pago_com_reserva   NUMBER(1) DEFAULT 0       NOT NULL,
  a_confirmar        NUMBER(1) DEFAULT 0       NOT NULL,
  conferido          NUMBER(1) DEFAULT 0       NOT NULL,
  conferido_em       TIMESTAMP WITH TIME ZONE,
  recorrencia_id     NUMBER,
  parcelamento_id    NUMBER,
  parcela_numero     NUMBER(3),
  importacao_id      NUMBER,
  chave_importacao   VARCHAR2(64),
  criado_em          TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_em      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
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
  CONSTRAINT ck_lanc_competencia CHECK (competencia = TRUNC(competencia, 'MM')),
  CONSTRAINT ck_lanc_flags CHECK (competencia_manual IN (0, 1) AND pago_com_reserva IN (0, 1)
                                  AND a_confirmar IN (0, 1) AND conferido IN (0, 1)),
  CONSTRAINT ck_lanc_reserva CHECK (pago_com_reserva = 0 OR tipo = 'DESPESA'),
  CONSTRAINT ck_lanc_parcela CHECK (
    (parcelamento_id IS NULL AND parcela_numero IS NULL) OR
    (parcelamento_id IS NOT NULL AND parcela_numero IS NOT NULL))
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
CREATE UNIQUE INDEX ux_lanc_recorrencia_comp
  ON lancamento (CASE WHEN recorrencia_id IS NOT NULL THEN recorrencia_id END,
                 CASE WHEN recorrencia_id IS NOT NULL THEN competencia END);
CREATE UNIQUE INDEX ux_lanc_parcela
  ON lancamento (CASE WHEN parcelamento_id IS NOT NULL THEN parcelamento_id END,
                 CASE WHEN parcelamento_id IS NOT NULL THEN parcela_numero END);
CREATE UNIQUE INDEX ux_lanc_chave_importacao
  ON lancamento (CASE WHEN chave_importacao IS NOT NULL THEN usuario_id END,
                 CASE WHEN chave_importacao IS NOT NULL THEN chave_importacao END);

CREATE TABLE acerto (
  id             NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id     NUMBER                    NOT NULL,
  responsavel_id NUMBER                    NOT NULL,
  data_acerto    DATE                      NOT NULL,
  valor          NUMBER(14,2)              NOT NULL,
  sentido        VARCHAR2(10)              NOT NULL,
  observacao     VARCHAR2(300),
  criado_em      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_acerto PRIMARY KEY (id),
  CONSTRAINT fk_acerto_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_acerto_responsavel FOREIGN KEY (responsavel_id) REFERENCES responsavel (id),
  CONSTRAINT ck_acerto_valor CHECK (valor > 0),
  CONSTRAINT ck_acerto_sentido CHECK (sentido IN ('RECEBIDO', 'PAGO'))
);
CREATE INDEX ix_acerto_responsavel ON acerto (usuario_id, responsavel_id, data_acerto);

CREATE TABLE meta_mensal (
  id          NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id  NUMBER                    NOT NULL,
  competencia DATE                      NOT NULL,
  valor_meta  NUMBER(14,2)              NOT NULL,
  CONSTRAINT pk_meta_mensal PRIMARY KEY (id),
  CONSTRAINT fk_meta_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT uq_meta_competencia UNIQUE (usuario_id, competencia),
  CONSTRAINT ck_meta_valor CHECK (valor_meta >= 0),
  CONSTRAINT ck_meta_competencia CHECK (competencia = TRUNC(competencia, 'MM'))
);

-- ---------------------------------------------------------------------- fatura

CREATE TABLE fatura (
  id                NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id        NUMBER                    NOT NULL,
  meio_pagamento_id NUMBER                    NOT NULL,
  competencia       DATE                      NOT NULL,
  data_fechamento   DATE,
  data_vencimento   DATE,
  total_fatura      NUMBER(14,2)              NOT NULL,
  status            VARCHAR2(15) DEFAULT 'EM_CONFERENCIA' NOT NULL,
  metodo_extracao   VARCHAR2(10)              NOT NULL,
  hash_arquivo      CHAR(64)                  NOT NULL,
  diferenca_extracao NUMBER(14,2) DEFAULT 0   NOT NULL,
  nota_fechamento   VARCHAR2(500),
  importada_em      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  fechada_em        TIMESTAMP WITH TIME ZONE,
  CONSTRAINT pk_fatura PRIMARY KEY (id),
  CONSTRAINT fk_fatura_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_fatura_meio FOREIGN KEY (meio_pagamento_id) REFERENCES meio_pagamento (id),
  CONSTRAINT uq_fatura_competencia UNIQUE (usuario_id, meio_pagamento_id, competencia),
  CONSTRAINT uq_fatura_hash UNIQUE (usuario_id, hash_arquivo),
  CONSTRAINT ck_fatura_status CHECK (status IN ('EM_CONFERENCIA', 'FECHADA')),
  CONSTRAINT ck_fatura_metodo CHECK (metodo_extracao IN ('PARSER', 'LLM')),
  CONSTRAINT ck_fatura_competencia CHECK (competencia = TRUNC(competencia, 'MM')),
  CONSTRAINT ck_fatura_fechamento CHECK (
    (status = 'FECHADA' AND fechada_em IS NOT NULL) OR (status = 'EM_CONFERENCIA'))
);
CREATE INDEX ix_fatura_meio ON fatura (meio_pagamento_id);

CREATE TABLE fatura_item (
  id                NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  fatura_id         NUMBER                    NOT NULL,
  ordem             NUMBER(5)                 NOT NULL,
  data_item         DATE                      NOT NULL,
  descricao_original VARCHAR2(300)            NOT NULL,
  descricao_normalizada VARCHAR2(300)         NOT NULL,
  valor             NUMBER(14,2)              NOT NULL,
  parcela_numero    NUMBER(3),
  parcela_total     NUMBER(3),
  categoria_item    VARCHAR2(10) DEFAULT 'COMPRA' NOT NULL,
  lancamento_id     NUMBER,
  status            VARCHAR2(15) DEFAULT 'PENDENTE' NOT NULL,
  pontuacao         NUMBER(5,2),
  decisao_usuario   NUMBER(1) DEFAULT 0       NOT NULL,
  nota              VARCHAR2(300),
  CONSTRAINT pk_fatura_item PRIMARY KEY (id),
  CONSTRAINT fk_fi_fatura FOREIGN KEY (fatura_id) REFERENCES fatura (id) ON DELETE CASCADE,
  CONSTRAINT fk_fi_lancamento FOREIGN KEY (lancamento_id) REFERENCES lancamento (id) ON DELETE SET NULL,
  CONSTRAINT uq_fi_lancamento UNIQUE (lancamento_id),
  CONSTRAINT uq_fi_ordem UNIQUE (fatura_id, ordem),
  CONSTRAINT ck_fi_categoria CHECK (categoria_item IN ('COMPRA', 'ESTORNO', 'PAGAMENTO', 'ENCARGO', 'ANUIDADE', 'OUTRO')),
  CONSTRAINT ck_fi_status CHECK (status IN ('PENDENTE', 'CONFERIDO', 'PROVAVEL', 'DIVERGENTE', 'SO_NA_FATURA', 'DUPLICADO', 'IGNORADO')),
  CONSTRAINT ck_fi_decisao CHECK (decisao_usuario IN (0, 1)),
  CONSTRAINT ck_fi_parcela CHECK (
    (parcela_numero IS NULL AND parcela_total IS NULL) OR
    (parcela_numero IS NOT NULL AND parcela_total IS NOT NULL AND parcela_numero <= parcela_total))
);
CREATE INDEX ix_fi_fatura_status ON fatura_item (fatura_id, status);

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (1, 'Esquema inicial');
COMMIT;
