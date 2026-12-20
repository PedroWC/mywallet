-- 007: T2-O1, M-07 e M-10.
-- M-07: `usuario.tokens_validos_apos` — o access token com `iat` anterior a esse instante deixa de valer
--   (logout, troca ou redefinição de senha, encerrar sessões, bloqueio). NULL = nenhum corte. Só aditiva:
--   a versão anterior da API ignora a coluna. A regra é aplicada na T3 do plano da onda.
-- M-10: índices para as consultas de auditoria (listagem do admin ordena por criado_em DESC, id DESC;
--   expurgo e exclusão de conta filtram por alvo_id).
-- Caminho de volta:
--   DROP INDEX ix_auditoria_alvo;
--   DROP INDEX ix_auditoria_criado_em_id;
--   ALTER TABLE usuario DROP COLUMN tokens_validos_apos;

ALTER TABLE usuario ADD COLUMN tokens_validos_apos timestamptz;

CREATE INDEX ix_auditoria_alvo ON auditoria (alvo_id);
CREATE INDEX ix_auditoria_criado_em_id ON auditoria (criado_em DESC, id DESC);

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (7, 'tokens_validos_apos em usuario e índices de auditoria');
