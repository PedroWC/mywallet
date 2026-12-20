-- 008: T2-O3, funcionalidade 7 (F4), lançamentos por tipo (spec-lancamentos-por-tipo.md, seção 6).
-- O aporte à reserva não tem meio de pagamento (a reserva é única do usuário, RN-RES-07): `meio_pagamento_id`
-- passa a aceitar nulo em `lancamento` e `recorrencia`, só para `APORTE_RESERVA`. Parcela só existe em despesa e
-- só despesa ou estorno pode estar conferido com item de fatura.
-- Compatível com a versão anterior da API: nenhuma linha muda; ela só deixa de ver meio nulo, que ela nunca grava.
-- Dados existentes não são reescritos: aportes antigos mantêm o meio e a categoria que já têm.
-- Caminho de volta (preenche o meio nulo com o primeiro meio ativo do usuário antes de recolocar NOT NULL):
--   ALTER TABLE lancamento DROP CONSTRAINT ck_lanc_meio_por_tipo, DROP CONSTRAINT ck_lanc_parcela_so_despesa,
--     DROP CONSTRAINT ck_lanc_conferido_por_tipo;
--   ALTER TABLE recorrencia DROP CONSTRAINT ck_rec_meio_por_tipo;
--   UPDATE lancamento l SET meio_pagamento_id = (SELECT min(m.id) FROM meio_pagamento m WHERE m.usuario_id = l.usuario_id)
--     WHERE meio_pagamento_id IS NULL;
--   UPDATE recorrencia r SET meio_pagamento_id = (SELECT min(m.id) FROM meio_pagamento m WHERE m.usuario_id = r.usuario_id)
--     WHERE meio_pagamento_id IS NULL;
--   ALTER TABLE lancamento ALTER COLUMN meio_pagamento_id SET NOT NULL;
--   ALTER TABLE recorrencia ALTER COLUMN meio_pagamento_id SET NOT NULL;

-- Pré-checagem: falha com mensagem clara em vez de corromper (CA-16).
DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM lancamento WHERE parcelamento_id IS NOT NULL AND tipo <> 'DESPESA';
  IF n > 0 THEN
    RAISE EXCEPTION '008: % lançamento(s) parcelado(s) que não são DESPESA; corrija antes de migrar', n;
  END IF;
  SELECT count(*) INTO n FROM lancamento WHERE conferido AND tipo NOT IN ('DESPESA', 'ESTORNO');
  IF n > 0 THEN
    RAISE EXCEPTION '008: % lançamento(s) conferido(s) que não são DESPESA nem ESTORNO; corrija antes de migrar', n;
  END IF;
END $$;

ALTER TABLE lancamento ALTER COLUMN meio_pagamento_id DROP NOT NULL;
ALTER TABLE recorrencia ALTER COLUMN meio_pagamento_id DROP NOT NULL;

ALTER TABLE lancamento
  ADD CONSTRAINT ck_lanc_meio_por_tipo CHECK (tipo = 'APORTE_RESERVA' OR meio_pagamento_id IS NOT NULL),
  ADD CONSTRAINT ck_lanc_parcela_so_despesa CHECK (parcelamento_id IS NULL OR tipo = 'DESPESA'),
  ADD CONSTRAINT ck_lanc_conferido_por_tipo CHECK (NOT conferido OR tipo IN ('DESPESA', 'ESTORNO'));

ALTER TABLE recorrencia
  ADD CONSTRAINT ck_rec_meio_por_tipo CHECK (tipo = 'APORTE_RESERVA' OR meio_pagamento_id IS NOT NULL);

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (8, 'meio de pagamento nulo no aporte à reserva e CHECK por tipo em lancamento');
