-- 016: lembretes de vencimento por e-mail (docs/superpowers/specs/2026-12-24-lembretes-design.md, RN-LEM-01 a 07).
-- `lembrete_enviado` registra cada vencimento já avisado, para sair no máximo um e-mail por vencimento, mesmo com
-- duas instâncias da API. Guarda só ids e a data do calendário: nunca nome, valor ou endereço. Expurgo em 90 dias.
-- `referencia_id` é meio_pagamento.id (FATURA) ou recorrencia.id (FIXO), sem FK: o cadastro pode ser excluído.
-- As duas preferências nascem desligadas, inclusive nas contas existentes.
-- Só aditiva: a versão anterior da API ignora a tabela e as colunas.
-- Caminho de volta (perde só a escolha de ligar os lembretes):
--   DROP TABLE lembrete_enviado;
--   ALTER TABLE parametro_usuario DROP COLUMN lembrar_faturas, DROP COLUMN lembrar_fixos;
--   DELETE FROM schema_version WHERE versao = 16;

CREATE TABLE lembrete_enviado (
  usuario_id     integer     NOT NULL,
  tipo           varchar(10) NOT NULL,
  referencia_id  integer     NOT NULL,
  -- Vencimento pelo calendário, mesmo que a fatura importada traga outra data.
  referente_a    date        NOT NULL,
  criado_em      timestamptz NOT NULL,
  CONSTRAINT pk_lembrete_enviado PRIMARY KEY (usuario_id, tipo, referencia_id, referente_a),
  CONSTRAINT fk_lembrete_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT ck_lembrete_tipo CHECK (tipo IN ('FATURA', 'FIXO'))
);

ALTER TABLE parametro_usuario
  ADD COLUMN lembrar_faturas boolean NOT NULL DEFAULT false,
  ADD COLUMN lembrar_fixos   boolean NOT NULL DEFAULT false;

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (16, 'lembretes de vencimento: preferências e registro do que já foi avisado');
