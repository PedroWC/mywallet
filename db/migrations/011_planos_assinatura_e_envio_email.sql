-- 011: T2-O4, planos, assinatura e registro de envio de e-mail (ADR-18, docs/superpowers/specs/2026-12-20-t2-o4-fundacao-de-plataforma-design.md).
-- `plano` é o catálogo (limites em jsonb, editáveis pelo admin sem deploy; chave ausente = sem limite).
-- `assinatura` tem exatamente uma linha por usuário (UNIQUE) e leva o plano, o status, os limites extras
-- (cota extra concedida pelo admin) e, na cortesia, o fim e o plano para o qual a conta volta.
-- `envio_email` guarda só o desfecho de cada envio (tipo, status, tentativas, erro curto): nunca o endereço
-- de destino, o assunto nem o corpo, que levam token (RNF-09, RNF-11).
-- Toda conta existente entra no plano FUNDADOR (sem limite); o plano padrão para novas contas também é o FUNDADOR.
-- Os índices em `lancamento (usuario_id, criado_em)` e `fatura (usuario_id, importada_em)` servem à contagem de uso.
-- Só aditiva: a versão anterior da API ignora as tabelas e os índices.
-- Caminho de volta:
--   DROP INDEX ix_fatura_usuario_importada;
--   DROP INDEX ix_lanc_usuario_criado;
--   DROP TABLE envio_email;
--   DROP TABLE assinatura;
--   DROP TABLE plano;
--   ALTER TABLE usuario DROP COLUMN email_verificado_em;
--   DELETE FROM schema_version WHERE versao = 11;

CREATE TABLE plano (
  id             integer GENERATED ALWAYS AS IDENTITY,
  codigo         varchar(20)  NOT NULL,
  nome           varchar(60)  NOT NULL,
  ativo          boolean      NOT NULL DEFAULT true,
  padrao         boolean      NOT NULL DEFAULT false,
  limites        jsonb        NOT NULL DEFAULT '{}'::jsonb,
  atualizado_em  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_plano PRIMARY KEY (id),
  CONSTRAINT uq_plano_codigo UNIQUE (codigo),
  CONSTRAINT ck_plano_codigo CHECK (codigo ~ '^[A-Z][A-Z_]*$'),
  CONSTRAINT ck_plano_nome CHECK (nome <> ''),
  CONSTRAINT ck_plano_limites CHECK (jsonb_typeof(limites) = 'object'),
  CONSTRAINT ck_plano_padrao_ativo CHECK (NOT padrao OR ativo)
);
-- No máximo um plano padrão.
CREATE UNIQUE INDEX ux_plano_padrao ON plano (padrao) WHERE padrao;

CREATE TABLE assinatura (
  id                 integer GENERATED ALWAYS AS IDENTITY,
  usuario_id         integer      NOT NULL,
  plano_id           integer      NOT NULL,
  status             varchar(20)  NOT NULL DEFAULT 'ATIVA',
  limites_extra      jsonb        NOT NULL DEFAULT '{}'::jsonb,
  fim_em             timestamptz,
  plano_apos_fim_id  integer,
  motivo             varchar(200),
  criado_em          timestamptz  NOT NULL DEFAULT now(),
  atualizado_em      timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_assinatura PRIMARY KEY (id),
  CONSTRAINT uq_assinatura_usuario UNIQUE (usuario_id),
  CONSTRAINT fk_assinatura_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_assinatura_plano FOREIGN KEY (plano_id) REFERENCES plano (id),
  CONSTRAINT fk_assinatura_plano_apos_fim FOREIGN KEY (plano_apos_fim_id) REFERENCES plano (id),
  CONSTRAINT ck_assinatura_status CHECK (status IN ('TESTE', 'ATIVA', 'SOMENTE_LEITURA', 'CANCELADA')),
  CONSTRAINT ck_assinatura_extra CHECK (jsonb_typeof(limites_extra) = 'object'),
  -- Cortesia: o fim e o plano de volta andam juntos.
  CONSTRAINT ck_assinatura_cortesia CHECK ((fim_em IS NULL) = (plano_apos_fim_id IS NULL))
);
CREATE INDEX ix_assinatura_plano ON assinatura (plano_id);

CREATE TABLE envio_email (
  id          integer GENERATED ALWAYS AS IDENTITY,
  usuario_id  integer,
  tipo        varchar(15)  NOT NULL,
  status      varchar(10)  NOT NULL,
  tentativas  smallint     NOT NULL,
  erro        varchar(200),
  criado_em   timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_envio_email PRIMARY KEY (id),
  CONSTRAINT fk_envio_email_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE SET NULL,
  CONSTRAINT ck_envio_email_tipo CHECK (tipo IN ('CONVITE', 'REDEFINICAO', 'AVISO')),
  CONSTRAINT ck_envio_email_status CHECK (status IN ('ENVIADO', 'FALHOU')),
  CONSTRAINT ck_envio_email_tentativas CHECK (tentativas BETWEEN 1 AND 10)
);
CREATE INDEX ix_envio_email_criado_em ON envio_email (criado_em);

CREATE INDEX ix_lanc_usuario_criado ON lancamento (usuario_id, criado_em);
CREATE INDEX ix_fatura_usuario_importada ON fatura (usuario_id, importada_em);

-- E1: e-mail verificado. Hoje toda conta nasce de um convite enviado ao próprio e-mail (ou do operador),
-- então as existentes contam como verificadas na data de criação; o cadastro público (T2-O5) grava nulo
-- até a confirmação.
ALTER TABLE usuario ADD COLUMN email_verificado_em timestamptz;
UPDATE usuario SET email_verificado_em = criado_em;

-- Catálogo inicial. Os limites do GRATUITO e do PESSOAL são provisórios e o admin os edita sem deploy.
INSERT INTO plano (codigo, nome, padrao, limites) VALUES
  ('FUNDADOR', 'Fundador', true, '{}'::jsonb),
  ('GRATUITO', 'Gratuito', false,
   '{"lancamentosPorMes":100,"faturasPorMes":2,"mesesDeHistorico":6,"meiosPagamento":5,"responsaveis":3,"veiculos":1,"recorrencias":10,"etiquetas":20,"tokensApi":1}'::jsonb),
  ('PESSOAL', 'Pessoal', false,
   '{"lancamentosPorMes":1000,"faturasPorMes":10,"mesesDeHistorico":36,"meiosPagamento":20,"responsaveis":10,"veiculos":5,"recorrencias":50,"etiquetas":100,"tokensApi":3}'::jsonb);

-- Pré-checagem: tem de existir exatamente um plano padrão antes de atribuir assinaturas.
DO $$
BEGIN
  IF (SELECT count(*) FROM plano WHERE padrao) <> 1 THEN
    RAISE EXCEPTION 'Migração 011: o catálogo precisa de exatamente um plano padrão';
  END IF;
END $$;

INSERT INTO assinatura (usuario_id, plano_id, status)
SELECT u.id, (SELECT id FROM plano WHERE codigo = 'FUNDADOR'), 'ATIVA' FROM usuario u;

INSERT INTO schema_version (versao, descricao) VALUES (11, 'planos, assinatura e registro de envio de e-mail');
