-- 010: T2-O3, #8, etiquetas de lançamento (docs/superpowers/specs/2026-12-20-t2-o3-nucleo-do-lancamento-design.md, seção 3).
-- `etiqueta` é um cadastro do usuário (nome único comparado normalizado, RN-LAN-11); `lancamento_etiqueta` liga
-- lançamento e etiqueta (N:N). Marcar com etiqueta não altera competência, fatura, conferência nem totais do mês.
-- RN-ISO-02 no banco: FKs compostas com `usuario_id` impedem vínculo entre usuários diferentes.
-- Excluir a etiqueta remove só os vínculos; excluir o lançamento ou a conta remove os vínculos em cascata.
-- Limites (10 por lançamento, 200 por usuário) são validados no caso de uso, não no banco.
-- Só aditiva: a versão anterior ignora as tabelas.
-- Caminho de volta:
--   DROP TABLE lancamento_etiqueta;
--   DROP TABLE etiqueta;

CREATE TABLE etiqueta (
  id                integer GENERATED ALWAYS AS IDENTITY,
  usuario_id        integer      NOT NULL,
  nome              varchar(40)  NOT NULL,
  nome_normalizado  varchar(40)  NOT NULL,
  criado_em         timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_etiqueta PRIMARY KEY (id),
  CONSTRAINT fk_etiqueta_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT uq_etiqueta_nome UNIQUE (usuario_id, nome_normalizado),
  CONSTRAINT uq_etiqueta_id_usuario UNIQUE (id, usuario_id),
  CONSTRAINT ck_etiqueta_nome CHECK (nome <> '' AND nome_normalizado <> '')
);

CREATE TABLE lancamento_etiqueta (
  usuario_id     integer NOT NULL,
  lancamento_id  integer NOT NULL,
  etiqueta_id    integer NOT NULL,
  CONSTRAINT pk_lancamento_etiqueta PRIMARY KEY (lancamento_id, etiqueta_id),
  CONSTRAINT fk_letq_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_letq_lancamento FOREIGN KEY (lancamento_id, usuario_id)
    REFERENCES lancamento (id, usuario_id) ON DELETE CASCADE,
  CONSTRAINT fk_letq_etiqueta FOREIGN KEY (etiqueta_id, usuario_id)
    REFERENCES etiqueta (id, usuario_id) ON DELETE CASCADE
);

CREATE INDEX ix_letq_usuario_etiqueta ON lancamento_etiqueta (usuario_id, etiqueta_id);

INSERT INTO schema_version (versao, descricao) VALUES (10, 'etiquetas de lançamento');
