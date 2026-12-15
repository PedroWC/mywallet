-- 007: exclusão de conta e metas da reserva.
-- Requisitos: RF-USR-07, RF-CFG-03, RN-USR-09 (o admin que criou convites pode ser excluído:
-- convite.criado_por passa a aceitar NULL e a FK vira ON DELETE SET NULL);
-- RF-RES-02 (meta da reserva por valor ou por percentual da receita, vigente a partir da competência).
-- Semântica de meta_mensal: valor_meta preenchido = meta em valor; pct_receita preenchido = percentual
-- (inteiro de 1 a 100); os dois nulos = "sem meta" a partir daquela competência.
-- parametro_usuario.pct_meta_reserva (001) fica sem uso.

ALTER TABLE convite MODIFY (criado_por NULL);
ALTER TABLE convite DROP CONSTRAINT fk_convite_criado_por;
ALTER TABLE convite ADD CONSTRAINT fk_convite_criado_por FOREIGN KEY (criado_por) REFERENCES usuario (id) ON DELETE SET NULL;

ALTER TABLE meta_mensal MODIFY (valor_meta NULL);
ALTER TABLE meta_mensal ADD (pct_receita NUMBER(5,2));
ALTER TABLE meta_mensal ADD CONSTRAINT ck_meta_tipo CHECK (valor_meta IS NULL OR pct_receita IS NULL);
ALTER TABLE meta_mensal ADD CONSTRAINT ck_meta_pct CHECK (pct_receita IS NULL OR (pct_receita BETWEEN 1 AND 100 AND pct_receita = TRUNC(pct_receita)));

INSERT INTO schema_version (versao, descricao) VALUES (7, 'Exclusao de conta e metas da reserva');
