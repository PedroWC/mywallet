-- 003: nomes de cadastro únicos sem diferença de caixa.
-- Requisito: RN-CAD-03 ("Ana" e "ana" são o mesmo nome para o mesmo usuário).
-- As constraints uq_*_nome da 001 continuam valendo (sensíveis à caixa); estes índices
-- funcionais acrescentam a comparação em UPPER(nome).

CREATE UNIQUE INDEX ux_meio_nome_ci ON meio_pagamento (usuario_id, UPPER(nome));
CREATE UNIQUE INDEX ux_responsavel_nome_ci ON responsavel (usuario_id, UPPER(nome));
CREATE UNIQUE INDEX ux_categoria_nome_ci ON categoria (usuario_id, UPPER(nome));

INSERT INTO schema_version (versao, descricao) VALUES (3, 'Nomes de cadastro unicos sem diferenca de caixa');
