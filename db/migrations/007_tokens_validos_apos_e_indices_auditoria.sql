-- 007: T2-O1, M-07 e M-10.
-- M-07: `usuario.tokens_validos_apos` — o access token com `iat` anterior a esse instante deixa de valer
--   (logout, troca ou redefinição de senha, encerrar sessões, bloqueio). NULL = nenhum corte. Só aditiva:
--   a versão anterior da API ignora a coluna. A regra é aplicada na T3 do plano da onda.
-- M-10: índice por alvo_id (expurgo e exclusão de conta filtram por ele). A listagem do admin já é atendida por
--   ix_auditoria_criado_em com ordenação incremental: um índice (criado_em DESC, id DESC) não foi escolhido pelo planejador.
-- Caminho de volta:
--   DROP INDEX ix_auditoria_alvo;
--   ALTER TABLE usuario DROP COLUMN tokens_validos_apos;

ALTER TABLE usuario ADD COLUMN tokens_validos_apos timestamptz;

CREATE INDEX ix_auditoria_alvo ON auditoria (alvo_id);

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (7, 'tokens_validos_apos em usuario e índice de auditoria por alvo');
