-- 002: idempotência do POST de lançamento.
-- Requisitos: RNF-21, UC-06 E2, HU-09 #6.
-- Guarda a chave enviada pelo cliente (por usuário) e o hash do corpo, para devolver o mesmo
-- lançamento em reenvios e rejeitar a mesma chave com corpo diferente.
-- Retenção: as linhas valem indefinidamente nesta fase; o expurgo (> 30 dias por criado_em)
-- fica para a Fase 5.

CREATE TABLE idempotencia (
  id            NUMBER GENERATED ALWAYS AS IDENTITY NOT NULL,
  usuario_id    NUMBER        NOT NULL,
  chave         VARCHAR2(80)  NOT NULL,
  hash_corpo    CHAR(64)      NOT NULL,
  lancamento_id NUMBER,
  criado_em     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_idempotencia PRIMARY KEY (id),
  CONSTRAINT fk_idem_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_idem_lancamento FOREIGN KEY (lancamento_id) REFERENCES lancamento (id) ON DELETE SET NULL,
  CONSTRAINT uq_idempotencia_chave UNIQUE (usuario_id, chave)
);
CREATE INDEX ix_idem_lancamento ON idempotencia (lancamento_id);
CREATE INDEX ix_idem_criado_em ON idempotencia (criado_em);

INSERT INTO schema_version (versao, descricao) VALUES (2, 'Idempotencia do POST de lancamento');
