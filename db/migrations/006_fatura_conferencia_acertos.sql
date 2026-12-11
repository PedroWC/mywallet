-- 006: fatura, conferência e acertos (Fase 4).
-- Requisitos: RF-FAT-01 (itens da fatura por usuário), RN-FAT-18, RF-ARE-03 (acerto idempotente),
-- RNF-21 (idempotência) e a regra "toda tabela financeira tem usuario_id".
-- fatura_item está vazia: nenhuma versão anterior gravou faturas, então usuario_id NOT NULL
-- entra direto, sem preenchimento prévio.
-- Textos passam a limite em caracteres (como na 004). Nenhuma dessas colunas tem índice funcional.

ALTER TABLE fatura_item ADD (usuario_id NUMBER NOT NULL);
ALTER TABLE fatura_item ADD CONSTRAINT fk_fi_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE;
CREATE INDEX ix_fi_usuario_fatura ON fatura_item (usuario_id, fatura_id);

ALTER TABLE fatura_item MODIFY (descricao_original VARCHAR2(300 CHAR), descricao_normalizada VARCHAR2(300 CHAR), nota VARCHAR2(300 CHAR));
ALTER TABLE fatura MODIFY (nota_fechamento VARCHAR2(500 CHAR));
ALTER TABLE acerto MODIFY (observacao VARCHAR2(300 CHAR));

ALTER TABLE idempotencia ADD (acerto_id NUMBER);
ALTER TABLE idempotencia ADD CONSTRAINT fk_idem_acerto FOREIGN KEY (acerto_id) REFERENCES acerto (id) ON DELETE SET NULL;
CREATE INDEX ix_idem_acerto ON idempotencia (acerto_id);

INSERT INTO schema_version (versao, descricao) VALUES (6, 'Fatura, conferencia e acertos');
