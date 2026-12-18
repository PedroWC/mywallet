-- 004: erros do navegador reportados pelo próprio app (M-14, Onda 2).
-- Só aditiva (tabela nova): a versão anterior da API ignora. Caminho de volta: DROP TABLE erro_cliente;
-- Sem usuario_id e sem IP, de propósito: a triagem precisa do erro, não de quem o teve (RNF-11), e a
-- exclusão de conta não precisa tocar nesta tabela. Retenção de 30 dias no expurgo diário.

CREATE TABLE erro_cliente (
  id          uuid         NOT NULL,            -- gerado no cliente: o reenvio do mesmo erro é idempotente
  mensagem    varchar(500) NOT NULL,
  pilha       varchar(4000),
  origem      varchar(20)  NOT NULL,
  rota        varchar(200),                     -- só o path, sem query string e com ids trocados por :id
  request_id  varchar(64),                      -- origem = 'api': liga ao log do servidor
  status_http smallint,
  versao_app  varchar(40),
  user_agent  varchar(300),
  ocorrido_em timestamptz  NOT NULL,            -- relógio do cliente, só informativo
  criado_em   timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_erro_cliente PRIMARY KEY (id),
  CONSTRAINT ck_erro_cliente_mensagem CHECK (mensagem <> ''),
  CONSTRAINT ck_erro_cliente_origem CHECK (origem IN ('excecao', 'promessa', 'renderizacao', 'api'))
);

CREATE INDEX ix_erro_cliente_criado_em ON erro_cliente (criado_em);

-- ------------------------------------------------------------------- registro

INSERT INTO schema_version (versao, descricao) VALUES (4, 'Erros do navegador (erro_cliente)');
