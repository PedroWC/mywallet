-- 004: limites de texto em caracteres, não em bytes.
-- Motivo: com NLS_LENGTH_SEMANTICS=BYTE, VARCHAR2(n) conta bytes; texto acentuado dentro do
-- limite em caracteres validado pelo zod estourava a coluna (ORA-12899 -> 500).
-- Requisitos: RF-CAD-01..03 (nomes de cadastro), RF-LAN-01/03 (estabelecimento e observação),
-- RN-CAD-03, HU-09/HU-11; perfil (nome do usuário) da Fase 1.

ALTER TABLE usuario MODIFY (nome VARCHAR2(120 CHAR));
ALTER TABLE refresh_token MODIFY (user_agent VARCHAR2(300 CHAR));

-- Os índices funcionais da 003 (UPPER(nome)) impedem o MODIFY (ORA-30556): saem e voltam iguais.
DROP INDEX ux_responsavel_nome_ci;
ALTER TABLE responsavel MODIFY (nome VARCHAR2(80 CHAR));
CREATE UNIQUE INDEX ux_responsavel_nome_ci ON responsavel (usuario_id, UPPER(nome));

DROP INDEX ux_meio_nome_ci;
ALTER TABLE meio_pagamento MODIFY (nome VARCHAR2(80 CHAR));
CREATE UNIQUE INDEX ux_meio_nome_ci ON meio_pagamento (usuario_id, UPPER(nome));

DROP INDEX ux_categoria_nome_ci;
ALTER TABLE categoria MODIFY (nome VARCHAR2(80 CHAR));
CREATE UNIQUE INDEX ux_categoria_nome_ci ON categoria (usuario_id, UPPER(nome));

ALTER TABLE lancamento MODIFY (estabelecimento VARCHAR2(200 CHAR));
ALTER TABLE lancamento MODIFY (estabelecimento_normalizado VARCHAR2(200 CHAR));
ALTER TABLE lancamento MODIFY (observacao VARCHAR2(500 CHAR));

INSERT INTO schema_version (versao, descricao) VALUES (4, 'Limites de texto em caracteres');
