-- 013: T2-O7, cobrança (ADR-20, D-13, docs/superpowers/specs/2026-12-24-t2-o7-cobranca-design.md).
-- `plano` ganha preço mensal (nulo = não é vendido) e funcionalidades (chave com false = bloqueada; ausente = liberada).
-- `assinatura` ganha os dados que produzem `fim_em`: `gratis_ate` (teste ou cortesia), `pago_ate` (recalculado das
-- cobranças pagas) e o cancelamento da renovação. `origem` diz o caso.
-- `cobranca` é o histórico e nunca é apagada: a exclusão da conta só a desvincula (`usuario_id` nulo).
-- `evento_gateway` guarda o aviso recebido (tipo e id do recurso, nunca o corpo); `tarefa_gateway` é a fila de
-- cancelamentos e reembolsos. Nenhuma tabela guarda cartão, CPF, conta bancária ou e-mail do pagador.
-- A venda nasce desligada. Só aditiva: a versão anterior lê teste e pagamento como cortesia, mas não sabe
-- preservá-los ao editar a assinatura. Antes de voltar a versão: desligar a venda e não editar assinaturas.
-- Caminho de volta (depois da primeira cobrança real, exportar `cobranca` antes):
--   DROP TABLE cupom_uso;
--   DROP TABLE cupom;
--   DROP TABLE aviso_cobranca;
--   DROP TABLE tarefa_gateway;
--   DROP TABLE evento_gateway;
--   DROP TABLE cobranca;
--   DROP TABLE assinatura_gateway;
--   DROP TABLE configuracao_cobranca;
--   ALTER TABLE assinatura DROP COLUMN origem, DROP COLUMN gratis_ate, DROP COLUMN pago_ate, DROP COLUMN renovacao_cancelada_em, DROP COLUMN teste_usado_em;
--   ALTER TABLE plano DROP COLUMN preco_mensal, DROP COLUMN funcionalidades;
--   DELETE FROM schema_version WHERE versao = 13;

ALTER TABLE plano
  ADD COLUMN preco_mensal    numeric(14,2),
  ADD COLUMN funcionalidades jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD CONSTRAINT ck_plano_preco CHECK (preco_mensal > 0),
  ADD CONSTRAINT ck_plano_funcionalidades CHECK (jsonb_typeof(funcionalidades) = 'object');

ALTER TABLE assinatura
  ADD COLUMN origem                  varchar(10) NOT NULL DEFAULT 'PADRAO',
  ADD COLUMN gratis_ate              timestamptz,
  ADD COLUMN pago_ate                timestamptz,
  ADD COLUMN renovacao_cancelada_em  timestamptz,
  ADD COLUMN teste_usado_em          timestamptz,
  -- Sem CHECK entre `origem` e `fim_em`: a versão anterior grava cortesia sem preencher `origem`.
  ADD CONSTRAINT ck_assinatura_origem CHECK (origem IN ('PADRAO', 'CORTESIA', 'TESTE', 'PAGA'));
UPDATE assinatura SET origem = 'CORTESIA', gratis_ate = fim_em WHERE fim_em IS NOT NULL;

CREATE TABLE configuracao_cobranca (
  id              integer      NOT NULL DEFAULT 1,
  venda_ativa     boolean      NOT NULL DEFAULT false,
  dias_teste      smallint     NOT NULL DEFAULT 14,
  plano_teste_id  integer,
  dias_carencia   smallint     NOT NULL DEFAULT 7,
  atualizado_em   timestamptz  NOT NULL DEFAULT now(),
  atualizado_por  integer,
  CONSTRAINT pk_configuracao_cobranca PRIMARY KEY (id),
  CONSTRAINT fk_configuracao_cobranca_plano FOREIGN KEY (plano_teste_id) REFERENCES plano (id),
  CONSTRAINT fk_configuracao_cobranca_usuario FOREIGN KEY (atualizado_por) REFERENCES usuario (id) ON DELETE SET NULL,
  CONSTRAINT ck_configuracao_cobranca_unica CHECK (id = 1),
  CONSTRAINT ck_configuracao_cobranca_teste CHECK (dias_teste BETWEEN 1 AND 90),
  CONSTRAINT ck_configuracao_cobranca_carencia CHECK (dias_carencia BETWEEN 0 AND 30)
);
INSERT INTO configuracao_cobranca (id) VALUES (1);

CREATE TABLE assinatura_gateway (
  id              integer GENERATED ALWAYS AS IDENTITY,
  referencia      uuid          NOT NULL,
  usuario_id      integer,
  plano_id        integer       NOT NULL,
  preapproval_id  varchar(64),
  valor           numeric(14,2) NOT NULL,
  status          varchar(12)   NOT NULL DEFAULT 'PENDENTE',
  link            varchar(500),
  expira_em       timestamptz,
  versao_gateway  timestamptz,
  conferido_em    timestamptz,
  criado_em       timestamptz   NOT NULL DEFAULT now(),
  cancelada_em    timestamptz,
  CONSTRAINT pk_assinatura_gateway PRIMARY KEY (id),
  CONSTRAINT uq_assinatura_gateway_referencia UNIQUE (referencia),
  CONSTRAINT uq_assinatura_gateway_preapproval UNIQUE (preapproval_id),
  CONSTRAINT fk_assinatura_gateway_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE SET NULL,
  CONSTRAINT fk_assinatura_gateway_plano FOREIGN KEY (plano_id) REFERENCES plano (id),
  CONSTRAINT ck_assinatura_gateway_valor CHECK (valor > 0),
  CONSTRAINT ck_assinatura_gateway_status CHECK (status IN ('PENDENTE', 'AUTORIZADA', 'PAUSADA', 'CANCELADA', 'EXPIRADA'))
);
-- RN-COB-07: no máximo uma assinatura viva por conta.
CREATE UNIQUE INDEX ux_assinatura_gateway_viva ON assinatura_gateway (usuario_id)
  WHERE status IN ('PENDENTE', 'AUTORIZADA', 'PAUSADA');

CREATE TABLE cobranca (
  id                     integer GENERATED ALWAYS AS IDENTITY,
  referencia             uuid          NOT NULL,
  usuario_id             integer,
  plano_id               integer       NOT NULL,
  assinatura_gateway_id  integer,
  valor                  numeric(14,2) NOT NULL,
  meio                   varchar(10)   NOT NULL,
  status                 varchar(12)   NOT NULL DEFAULT 'PENDENTE',
  pago_em                timestamptz,
  periodo_inicio         timestamptz,
  periodo_fim            timestamptz,
  -- Foto do momento do pagamento: o recálculo da vigência não depende da configuração de hoje.
  carencia_dias          smallint,
  tolerancia_dias        smallint,
  inicio_minimo          timestamptz,
  gateway_pagamento_id   varchar(64),
  versao_gateway         timestamptz,
  conferido_em           timestamptz,
  link                   varchar(500),
  expira_em              timestamptz,
  divergencia            varchar(30),
  registrado_por         integer,
  observacao             varchar(200),
  criado_em              timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_cobranca PRIMARY KEY (id),
  CONSTRAINT uq_cobranca_referencia UNIQUE (referencia),
  CONSTRAINT uq_cobranca_pagamento UNIQUE (gateway_pagamento_id),
  CONSTRAINT fk_cobranca_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE SET NULL,
  CONSTRAINT fk_cobranca_plano FOREIGN KEY (plano_id) REFERENCES plano (id),
  CONSTRAINT fk_cobranca_assinatura FOREIGN KEY (assinatura_gateway_id) REFERENCES assinatura_gateway (id),
  CONSTRAINT fk_cobranca_registrado_por FOREIGN KEY (registrado_por) REFERENCES usuario (id) ON DELETE SET NULL,
  CONSTRAINT ck_cobranca_valor CHECK (valor > 0),
  CONSTRAINT ck_cobranca_meio CHECK (meio IN ('CARTAO', 'PIX', 'MANUAL')),
  CONSTRAINT ck_cobranca_status CHECK (status IN ('PENDENTE', 'PAGA', 'RECUSADA', 'EXPIRADA', 'ESTORNADA', 'CONTESTADA')),
  CONSTRAINT ck_cobranca_paga CHECK (status <> 'PAGA' OR pago_em IS NOT NULL)
);
CREATE INDEX ix_cobranca_usuario ON cobranca (usuario_id, id);
CREATE UNIQUE INDEX ux_cobranca_pix_pendente ON cobranca (usuario_id) WHERE status = 'PENDENTE' AND meio = 'PIX';

CREATE TABLE evento_gateway (
  id             integer GENERATED ALWAYS AS IDENTITY,
  tipo           varchar(40)  NOT NULL,
  recurso_id     varchar(64)  NOT NULL,
  requisicao_id  varchar(100),
  status         varchar(10)  NOT NULL DEFAULT 'RECEBIDO',
  -- Quantos avisos do mesmo recurso chegaram antes de ele ser processado.
  avisos         integer      NOT NULL DEFAULT 1,
  tentativas     integer      NOT NULL DEFAULT 0,
  proxima_em     timestamptz  NOT NULL DEFAULT now(),
  erro           varchar(100),
  criado_em      timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_evento_gateway PRIMARY KEY (id),
  CONSTRAINT ck_evento_gateway_status CHECK (status IN ('RECEBIDO', 'PROCESSADO', 'FALHOU'))
);
CREATE UNIQUE INDEX ux_evento_gateway_aberto ON evento_gateway (tipo, recurso_id) WHERE status <> 'PROCESSADO';
CREATE INDEX ix_evento_gateway_criado_em ON evento_gateway (criado_em);

CREATE TABLE tarefa_gateway (
  id                 integer GENERATED ALWAYS AS IDENTITY,
  tipo               varchar(20)  NOT NULL,
  alvo               varchar(64)  NOT NULL,
  chave_idempotencia uuid         NOT NULL,
  tentativas         integer      NOT NULL DEFAULT 0,
  proxima_em         timestamptz  NOT NULL DEFAULT now(),
  concluida_em       timestamptz,
  erro               varchar(100),
  criado_em          timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_tarefa_gateway PRIMARY KEY (id),
  -- Uma vez só por alvo: dois pedidos de reembolso do mesmo pagamento são o mesmo.
  CONSTRAINT uq_tarefa_gateway UNIQUE (tipo, alvo),
  CONSTRAINT ck_tarefa_gateway_tipo CHECK (tipo IN ('CANCELAR_ASSINATURA', 'REEMBOLSAR'))
);
CREATE INDEX ix_tarefa_gateway_aberta ON tarefa_gateway (proxima_em) WHERE concluida_em IS NULL;

CREATE TABLE aviso_cobranca (
  usuario_id   integer      NOT NULL,
  tipo         varchar(40)  NOT NULL,
  referente_a  date         NOT NULL,
  criado_em    timestamptz  NOT NULL DEFAULT now(),
  enviado_em   timestamptz,
  CONSTRAINT pk_aviso_cobranca PRIMARY KEY (usuario_id, tipo, referente_a),
  CONSTRAINT fk_aviso_cobranca_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE
);
CREATE INDEX ix_aviso_cobranca_a_enviar ON aviso_cobranca (criado_em) WHERE enviado_em IS NULL;

CREATE TABLE cupom (
  id          integer GENERATED ALWAYS AS IDENTITY,
  codigo      varchar(30)  NOT NULL,
  dias        smallint     NOT NULL,
  valido_ate  timestamptz,
  max_usos    integer,
  usos        integer      NOT NULL DEFAULT 0,
  ativo       boolean      NOT NULL DEFAULT true,
  criado_em   timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_cupom PRIMARY KEY (id),
  CONSTRAINT uq_cupom_codigo UNIQUE (codigo),
  CONSTRAINT ck_cupom_codigo CHECK (codigo ~ '^[A-Z0-9-]{3,30}$'),
  CONSTRAINT ck_cupom_dias CHECK (dias BETWEEN 1 AND 90),
  CONSTRAINT ck_cupom_usos CHECK (usos >= 0 AND (max_usos IS NULL OR usos <= max_usos))
);

CREATE TABLE cupom_uso (
  usuario_id  integer      NOT NULL,
  cupom_id    integer      NOT NULL,
  usado_em    timestamptz  NOT NULL DEFAULT now(),
  -- RN-TES-02: um cupom por conta.
  CONSTRAINT pk_cupom_uso PRIMARY KEY (usuario_id),
  CONSTRAINT fk_cupom_uso_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_cupom_uso_cupom FOREIGN KEY (cupom_id) REFERENCES cupom (id)
);

INSERT INTO schema_version (versao, descricao) VALUES (13, 'cobrança: preço, vigência paga, gateway, cupom e avisos');
