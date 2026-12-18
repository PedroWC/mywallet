-- 005: veículos e abastecimentos (funcionalidade 8, F1/F2; docs/spec-estatisticas-veiculo.md).
-- Só aditiva: tabelas novas e uma coluna com default. A versão anterior da API ignora tudo isso.
-- Caminho de volta (só antes de haver uso): DROP TABLE abastecimento; DROP TABLE veiculo;
-- ALTER TABLE categoria DROP COLUMN combustivel; depois do uso, a versão anterior só ignora as tabelas.
-- Sem veículo não existe linha em abastecimento (RN-VEI-02): km e preço não são guardados à toa (RNF-11).

CREATE TABLE veiculo (
  id                 integer GENERATED ALWAYS AS IDENTITY,
  usuario_id         integer      NOT NULL,
  nome               varchar(80)  NOT NULL,
  combustivel_padrao varchar(10)  NOT NULL DEFAULT 'GASOLINA',
  ativo              boolean      NOT NULL DEFAULT true,
  criado_em          timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_veiculo PRIMARY KEY (id),
  CONSTRAINT fk_veiculo_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT uq_veiculo_nome UNIQUE (usuario_id, nome),
  CONSTRAINT ck_veiculo_nome_preenchido CHECK (nome <> ''),
  CONSTRAINT ck_veiculo_combustivel CHECK (combustivel_padrao IN ('GASOLINA', 'ETANOL', 'DIESEL', 'GNV', 'OUTRO'))
);
CREATE UNIQUE INDEX ux_veiculo_nome_ci ON veiculo (usuario_id, upper(nome));

CREATE TABLE abastecimento (
  lancamento_id integer      NOT NULL,
  usuario_id    integer      NOT NULL,   -- redundante de propósito: toda consulta filtra por ele (RN-ISO)
  veiculo_id    integer      NOT NULL,
  odometro_km   integer      NOT NULL,
  preco_litro   numeric(8,3) NOT NULL,   -- reais por litro, 3 casas; na API vai em milésimos de real
  litros        numeric(9,3) NOT NULL,   -- na API vai em mililitros
  combustivel   varchar(10)  NOT NULL,
  tanque_cheio  boolean      NOT NULL DEFAULT true,
  CONSTRAINT pk_abastecimento PRIMARY KEY (lancamento_id),
  CONSTRAINT fk_abast_lancamento FOREIGN KEY (lancamento_id) REFERENCES lancamento (id) ON DELETE CASCADE,
  CONSTRAINT fk_abast_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE,
  CONSTRAINT fk_abast_veiculo FOREIGN KEY (veiculo_id) REFERENCES veiculo (id),
  CONSTRAINT ck_abast_odometro CHECK (odometro_km >= 0),
  CONSTRAINT ck_abast_preco CHECK (preco_litro > 0),
  CONSTRAINT ck_abast_litros CHECK (litros > 0),
  CONSTRAINT ck_abast_combustivel CHECK (combustivel IN ('GASOLINA', 'ETANOL', 'DIESEL', 'GNV', 'OUTRO'))
);
CREATE INDEX ix_abast_veiculo_km ON abastecimento (usuario_id, veiculo_id, odometro_km);

ALTER TABLE categoria ADD COLUMN combustivel boolean NOT NULL DEFAULT false;

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (5, 'Veículos, abastecimentos e categoria de combustível');
