-- 009: T2-O3, #10, dividir um lançamento entre responsáveis (spec-divisao-de-lancamento.md).
-- `lancamento_divisao` guarda uma linha por responsável DENTRO do mesmo lançamento (o item da fatura continua
-- casando com um só lançamento). Sem linhas = lançamento de um só responsável, como sempre. A soma das partes é
-- o valor do lançamento (validada no caso de uso; o PostgreSQL não valida soma entre tabelas).
-- RN-ISO-02 no banco: FKs compostas com `usuario_id` impedem divisão cruzando usuários.
-- A view `lancamento_parte` devolve uma linha por responsável (a parte dele) ou, sem divisão, o próprio
-- lançamento; as consultas por responsável (totais, a receber, extrato) leem dela.
-- Só aditiva: a versão anterior ignora a tabela e a view. Lançamentos antigos não ganham linhas.
-- Caminho de volta:
--   DROP VIEW lancamento_parte;
--   DROP TABLE lancamento_divisao;
--   DROP INDEX ux_lancamento_id_usuario, ux_responsavel_id_usuario;

CREATE UNIQUE INDEX ux_lancamento_id_usuario ON lancamento (id, usuario_id);
CREATE UNIQUE INDEX ux_responsavel_id_usuario ON responsavel (id, usuario_id);

CREATE TABLE lancamento_divisao (
  id              integer GENERATED ALWAYS AS IDENTITY,
  usuario_id      integer       NOT NULL,
  lancamento_id   integer       NOT NULL,
  responsavel_id  integer       NOT NULL,
  valor           numeric(14,2) NOT NULL,
  CONSTRAINT pk_lancamento_divisao PRIMARY KEY (id),
  CONSTRAINT fk_ldiv_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_ldiv_lancamento FOREIGN KEY (lancamento_id, usuario_id)
    REFERENCES lancamento (id, usuario_id) ON DELETE CASCADE,
  CONSTRAINT fk_ldiv_responsavel FOREIGN KEY (responsavel_id, usuario_id)
    REFERENCES responsavel (id, usuario_id),
  CONSTRAINT uq_ldiv_lancamento_responsavel UNIQUE (lancamento_id, responsavel_id),
  CONSTRAINT ck_ldiv_valor CHECK (valor > 0)
);

CREATE INDEX ix_ldiv_usuario ON lancamento_divisao (usuario_id, responsavel_id);

CREATE VIEW lancamento_parte AS
SELECT l.id, l.usuario_id, l.tipo, l.data_lancamento, l.competencia, l.estabelecimento,
       l.meio_pagamento_id, l.categoria_id, l.pago_com_reserva, l.recorrencia_id, l.parcelamento_id,
       l.parcela_numero,
       COALESCE(d.responsavel_id, l.responsavel_id) AS responsavel_id,
       COALESCE(d.valor, l.valor) AS valor
FROM lancamento l
LEFT JOIN lancamento_divisao d ON d.lancamento_id = l.id AND d.usuario_id = l.usuario_id;

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (9, 'lancamento_divisao e view lancamento_parte (divisão entre responsáveis)');
