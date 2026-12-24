-- 017: T2-O8 (D1, ADR-21, D-14, RN-PAP): papéis administrativos SUPORTE e FINANCEIRO, ao lado de ADMIN e USER.
-- Só troca dois CHECK por outros mais largos: nenhuma linha muda. As permissões de cada papel ficam no código
-- (`application/permissoes.ts`). O número 017 deixa um buraco de propósito: 014 a 016 são de outras entregas.
-- A versão anterior da API não conhece os papéis novos: antes de voltar, rebaixe-os.
-- Caminho de volta (nenhuma conta nem convite se perde):
--   UPDATE usuario SET papel = 'USER' WHERE papel IN ('SUPORTE', 'FINANCEIRO');
--   UPDATE convite SET papel = 'USER' WHERE papel IN ('SUPORTE', 'FINANCEIRO');
--   ALTER TABLE usuario DROP CONSTRAINT ck_usuario_papel, ADD CONSTRAINT ck_usuario_papel CHECK (papel IN ('ADMIN', 'USER'));
--   ALTER TABLE convite DROP CONSTRAINT ck_convite_papel, ADD CONSTRAINT ck_convite_papel CHECK (papel IN ('ADMIN', 'USER'));
--   DELETE FROM schema_version WHERE versao = 17;

ALTER TABLE usuario
  DROP CONSTRAINT ck_usuario_papel,
  ADD CONSTRAINT ck_usuario_papel CHECK (papel IN ('ADMIN', 'SUPORTE', 'FINANCEIRO', 'USER'));

ALTER TABLE convite
  DROP CONSTRAINT ck_convite_papel,
  ADD CONSTRAINT ck_convite_papel CHECK (papel IN ('ADMIN', 'SUPORTE', 'FINANCEIRO', 'USER'));

INSERT INTO schema_version (versao, descricao) VALUES (17, 'papéis SUPORTE e FINANCEIRO em usuario e convite');
