-- 005: limites de texto em caracteres nas tabelas da Fase 3.
-- Motivo (mesmo da 004): com NLS_LENGTH_SEMANTICS=BYTE, VARCHAR2(n) conta bytes; texto acentuado
-- dentro do limite em caracteres validado pelo zod estourava a coluna (ORA-12899 -> 500).
-- Requisitos: RF-REC-01 (fixos/recorrências), RF-PAR-01 (parcelamentos), RF-IMP-01 (importação).
-- Estas colunas não têm índice funcional (a 004 precisou recriar os de UPPER(nome), ORA-30556).

ALTER TABLE recorrencia MODIFY (descricao VARCHAR2(120 CHAR), estabelecimento VARCHAR2(200 CHAR));
ALTER TABLE parcelamento MODIFY (descricao VARCHAR2(120 CHAR), estabelecimento VARCHAR2(200 CHAR));
ALTER TABLE importacao MODIFY (arquivo_nome VARCHAR2(255 CHAR));

INSERT INTO schema_version (versao, descricao) VALUES (5, 'Texto em caracteres em fixos, parcelamentos e importacao');
