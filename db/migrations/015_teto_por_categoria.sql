-- 015: teto mensal por categoria (RN-TET, docs/superpowers/specs/2026-12-24-teto-por-categoria-design.md).
-- `meta_categoria` guarda uma definição por categoria e competência; vale até a próxima (como `meta_mensal`).
-- `valor_teto` nulo = "sem teto a partir desta competência". O recurso nasce desligado em `parametro_usuario`.
-- Só aditiva: a versão anterior da API ignora a tabela e a coluna.
-- Caminho de volta (apaga os tetos definidos):
--   ALTER TABLE parametro_usuario DROP COLUMN teto_por_categoria;
--   DROP TABLE meta_categoria;
--   DELETE FROM schema_version WHERE versao = 15;

CREATE TABLE meta_categoria (
  id            integer GENERATED ALWAYS AS IDENTITY,
  usuario_id    integer       NOT NULL,
  categoria_id  integer       NOT NULL,
  competencia   date          NOT NULL,
  valor_teto    numeric(14,2),
  CONSTRAINT pk_meta_categoria PRIMARY KEY (id),
  CONSTRAINT uq_meta_categoria UNIQUE (usuario_id, categoria_id, competencia),
  CONSTRAINT fk_meta_categoria_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_meta_categoria_categoria FOREIGN KEY (categoria_id) REFERENCES categoria (id) ON DELETE CASCADE,
  CONSTRAINT ck_meta_categoria_valor CHECK (valor_teto > 0),
  CONSTRAINT ck_meta_categoria_competencia CHECK (extract(day FROM competencia) = 1)
);
CREATE INDEX ix_meta_categoria_categoria ON meta_categoria (categoria_id);

ALTER TABLE parametro_usuario ADD COLUMN teto_por_categoria boolean NOT NULL DEFAULT false;

INSERT INTO schema_version (versao, descricao) VALUES (15, 'Teto mensal por categoria (meta_categoria)');
