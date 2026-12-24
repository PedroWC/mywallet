-- 014: C-01, desfazer a exclusão de lançamento (docs/superpowers/specs/2026-12-24-desfazer-exclusao-design.md, RN-LAN-13).
-- `lancamento_excluido` guarda por pouco tempo a cópia do lançamento excluído, com divisão, abastecimento e
-- etiquetas, para "Excluído. Desfazer" (10 minutos). O expurgo diário apaga as cópias com mais de 1 dia e a
-- exclusão da conta apaga todas. `dados` traz valores do usuário: nunca vai a log, auditoria ou mensagem de erro.
-- `dados` = { lancamento: {…}, divisoes: […], abastecimento: {…} | null, etiquetas: [id, …],
--   parcelamento: { valor, responsavel, categoria } | null } (este último, os valores da compra na hora da exclusão).
-- `lancamento_id` não tem FK: a linha de `lancamento` já não existe enquanto a cópia existe.
-- Só aditiva: a versão anterior da API ignora a tabela.
-- Caminho de volta:
--   DROP TABLE lancamento_excluido;
--   DELETE FROM schema_version WHERE versao = 14;

CREATE TABLE lancamento_excluido (
  usuario_id     integer     NOT NULL,
  lancamento_id  integer     NOT NULL,
  dados          jsonb       NOT NULL,
  excluido_em    timestamptz NOT NULL,
  CONSTRAINT pk_lancamento_excluido PRIMARY KEY (usuario_id, lancamento_id),
  CONSTRAINT fk_lancamento_excluido_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE
);

-- Expurgo diário.
CREATE INDEX ix_lancamento_excluido_em ON lancamento_excluido (excluido_em);

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (14, 'lancamento_excluido: cópia temporária para desfazer a exclusão');
