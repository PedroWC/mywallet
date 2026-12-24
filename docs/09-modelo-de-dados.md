# Modelo de dados

Banco PostgreSQL 18 (ADR-13). Fonte da verdade: as migrações em [`db/migrations/`](../db/migrations) (hoje, `001_schema.sql` e as seguintes até a 017). Este documento resume o que elas criam; em caso de divergência, vale o SQL.

## Diagrama

Só as colunas que sustentam as relações e as regras mais importantes. Todas as tabelas financeiras têm `usuario_id`, omitido das caixas para o desenho ficar legível.

```mermaid
erDiagram
    usuario ||--o{ convite : "criado_por (SET NULL)"
    usuario ||--o{ refresh_token : "sessões"
    usuario ||--o{ token_api : "tokens de API"
    usuario ||--o{ reset_senha_token : "redefinições"
    usuario ||--|| parametro_usuario : "preferências"
    usuario ||--o{ responsavel : ""
    usuario ||--o{ meio_pagamento : ""
    usuario ||--o{ categoria : ""
    usuario ||--o{ veiculo : ""
    veiculo ||--o{ abastecimento : ""
    lancamento ||--o| abastecimento : "1:1, cascata"
    usuario ||--o{ meta_mensal : "meta da reserva"
    usuario ||--o{ meta_categoria : ""
    categoria ||--o{ meta_categoria : "teto, cascata"
    usuario ||--o{ idempotencia : "chaves"

    responsavel ||--o{ lancamento : "quem gastou"
    meio_pagamento ||--o{ lancamento : "como pagou"
    categoria |o--o{ lancamento : "classificação"
    recorrencia |o--o{ lancamento : "fixo gerado"
    parcelamento |o--o{ lancamento : "parcela"
    importacao |o--o{ lancamento : "planilha"

    meio_pagamento ||--o{ recorrencia : ""
    responsavel ||--o{ recorrencia : ""
    categoria |o--o{ recorrencia : ""
    meio_pagamento ||--o{ parcelamento : ""
    responsavel ||--o{ parcelamento : ""
    categoria |o--o{ parcelamento : ""

    responsavel ||--o{ acerto : "recebido ou pago"

    meio_pagamento ||--o{ fatura : "cartão"
    fatura ||--o{ fatura_item : "itens do PDF"
    lancamento |o--o| fatura_item : "casamento 1 para 1"

    idempotencia }o--o| lancamento : "SET NULL"
    idempotencia }o--o| acerto : "SET NULL"

    usuario {
        int id PK
        varchar email UK "minúsculo"
        varchar papel "ADMIN, SUPORTE, FINANCEIRO ou USER"
        varchar status "ATIVO ou BLOQUEADO"
        int falhas_login
        timestamp bloqueado_ate
        timestamp tokens_validos_apos "007: corte de access tokens"
    }
    lancamento {
        int id PK
        varchar tipo "DESPESA RECEITA ESTORNO APORTE_RESERVA"
        date data_lancamento
        date competencia "dia 1 do mês"
        numeric valor "numeric(14,2), maior que 0"
        int meio_pagamento_id FK
        int responsavel_id FK
        int categoria_id FK
        int recorrencia_id FK
        int parcelamento_id FK
        int parcela_numero
        boolean conferido
    }
    meio_pagamento {
        int id PK
        varchar tipo "CREDITO DEBITO PIX DINHEIRO OUTRO"
        int dia_fechamento
        int dia_vencimento
        varchar emissor
    }
    recorrencia {
        int id PK
        varchar tipo
        numeric valor_padrao
        int dia_mes
        date inicio_competencia
        date fim_competencia
    }
    parcelamento {
        int id PK
        numeric valor_parcela
        int total_parcelas "2 a 120"
        date primeira_competencia
        timestamp cancelado_em
    }
    fatura {
        int id PK
        date competencia
        numeric total_fatura
        varchar status "EM_CONFERENCIA ou FECHADA"
        char hash_arquivo "SHA-256 do PDF"
    }
    fatura_item {
        int id PK
        int fatura_id FK
        int lancamento_id FK "único"
        varchar status "PENDENTE CONFERIDO PROVAVEL ..."
        numeric valor
    }
    acerto {
        int id PK
        int responsavel_id FK
        varchar sentido "RECEBIDO ou PAGO"
        numeric valor
    }
```

A tabela `auditoria` não tem chave estrangeira (`ator_id` e `alvo_id` são números soltos), então o registro de uma ação de conta não depende de o usuário continuar existindo. O índice `ix_auditoria_alvo (alvo_id)` (migração 007) serve ao expurgo e à exclusão de conta. `schema_version` registra as migrações aplicadas.

## Convenções

| Assunto | Regra |
|---|---|
| Chave primária | `id integer GENERATED ALWAYS AS IDENTITY` |
| Dinheiro | `numeric(14,2)` no banco; centavos inteiros no domínio e na API (ADR-03) |
| Booleano | `boolean` |
| Instante | `timestamptz`, em UTC |
| Data de negócio | `date`; competência é sempre o **primeiro dia do mês** (`CHECK (extract(day FROM ...) = 1)`) |
| Texto | `varchar(n)`, limite em **caracteres**; colunas obrigatórias têm `CHECK (... <> '')`, porque `''` não é `NULL` |
| Nomes | Tabelas e colunas em português, snake_case; constraints `pk_`, `fk_`, `uq_`, `ck_`; índices `ix_` e `ux_` |
| Isolamento | Toda tabela financeira tem `usuario_id` com FK `ON DELETE CASCADE` e índice iniciado por ele |
| Tokens | Convite, redefinição e refresh guardados só como SHA-256 em `char(64)` |
| Unicidade sem caixa | Índices únicos sobre `upper(nome)` por usuário |
| Unicidade condicional | Índices únicos parciais (`CREATE UNIQUE INDEX ... WHERE ...`) |
| Entre tabelas financeiras | FKs **sem** `CASCADE`: a exclusão de conta remove os filhos antes dos pais, na ordem dos módulos `statement`, `settlement`, `ledger`, `importing`, `budget`, `registry` (`composicao.ts`) |

## Dicionário

### Identidade

| Tabela | Para quê | Pontos de atenção |
|---|---|---|
| `usuario` | Conta, papel, status e bloqueio de login | `limite_token_minuto` e `limite_token_dia` (anuláveis, migração 003) ajustam o limite do token de API; `NULL` usa o padrão do papel (RN-USR-13); `tokens_validos_apos` (anulável, migração 007) corta os access tokens com `iat` anterior (M-07); `email` único e minúsculo; `papel` ADMIN ou USER; `falhas_login` e `bloqueado_ate` sustentam o bloqueio progressivo |
| `convite` | Convite para criar conta (não há cadastro público, D-05) | Token só como hash; `criado_por` vira `NULL` se o admin for excluído (baseline 001) |
| `refresh_token` | Sessões abertas | `familia_id` agrupa a rotação; reuso de token revoga a família (ADR-09) |
| `token_api` | Tokens `ext_...` de agente externo (migração 002, ADR-15) | Só o SHA-256 do token; `escopos` não vazio; `expira_em` obrigatório; revogar preenche `revogado_em`; apagar o usuário apaga os tokens |
| `reset_senha_token` | Links de redefinição de senha | Token como hash; uso único |
| `auditoria` | Ações de conta e segurança | Sem dados financeiros (RN-USR-08); `detalhe` é JSON |
| `parametro_usuario` | Preferências: fuso, tolerância de casamento, modo 50/30/20, `teto_por_categoria` (015), lembretes | Percentuais devem somar 100 (`ck_parametro_pct`); `lembrar_faturas` e `lembrar_fixos` nascem `false` (016, RN-LEM-01) |
| `lembrete_enviado` | Vencimento já avisado por e-mail, uma vez por conta, tipo, cartão ou fixo e data (016, RN-LEM-04) | Só ids e a data do calendário; `referencia_id` sem FK; cascata com o usuário; expurgo depois de 90 dias |
| `idempotencia` | Chaves `Idempotency-Key` já vistas | Aponta para o lançamento ou o acerto criado; expurgo diário de chaves com mais de 30 dias |

### Cadastros

| Tabela | Para quê | Pontos de atenção |
|---|---|---|
| `responsavel` | Quem gastou; **sem login** (ADR-10) | No máximo um titular por usuário (`ux_responsavel_titular`); o titular nunca fica inativo |
| `meio_pagamento` | Cartão, débito, Pix, dinheiro | Crédito exige dia de fechamento e de vencimento (`ck_meio_credito`) |
| `categoria` | Classificação do gasto | `grupo_orcamento` só tem efeito com o 50/30/20 ligado; `combustivel` marca a categoria que pede o bloco de abastecimento |
| `veiculo` | Carro do usuário, para estatísticas (funcionalidade 8) | Nome único sem caixa; só apelido e combustível padrão (RNF-11); excluir só sem abastecimento (FK sem cascata) |
| `abastecimento` | Km, preço e litros de um lançamento de combustível, 1:1 com `lancamento` | Só existe com veículo (RN-VEI-02); `usuario_id` redundante de propósito; some com o lançamento |

### Lançamentos

| Tabela | Para quê | Pontos de atenção |
|---|---|---|
| `lancamento` | Despesa, receita, estorno ou aporte na reserva | `origem` `APP` ou `AGENTE` (migração 002, `ck_lanc_origem`); `valor` > 0; `pago_com_reserva` só em despesa; `meio_pagamento_id` nulo só em `APORTE_RESERVA` (008, `ck_lanc_meio_por_tipo`); parcela só em `DESPESA` e `conferido` só em `DESPESA` ou `ESTORNO` (008); parcela exige `parcelamento_id` e `parcela_numero` juntos; índices únicos impedem fixo repetido na mesma competência (`ux_lanc_recorrencia_comp`), parcela repetida (`ux_lanc_parcela`) e linha de planilha reimportada (`ux_lanc_chave_importacao`) |
| `lancamento_divisao` | Parte de cada responsável num lançamento dividido (009) | FK composta `(lancamento_id, usuario_id)` e `(responsavel_id, usuario_id)` (RN-ISO-02); `ck_ldiv_valor` > 0; `uq_ldiv_lancamento_responsavel`; a visão `lancamento_parte` entrega uma linha por parte (ou o lançamento inteiro se não dividido) |
| `etiqueta` | Etiqueta do usuário (010) | `nome` até 40 caracteres e `nome_normalizado`, únicos por usuário (`uq_etiqueta_nome`); `uq_etiqueta_id_usuario` serve às FKs compostas |
| `lancamento_etiqueta` | Vínculo N:N entre lançamento e etiqueta (010) | PK `(lancamento_id, etiqueta_id)`; FKs compostas com `usuario_id` (RN-ISO-02) e `ON DELETE CASCADE` dos dois lados |
| `lancamento_excluido` | Cópia temporária do lançamento excluído, para desfazer (014, RN-LAN-13 a 18) | PK `(usuario_id, lancamento_id)`; `dados` jsonb com lançamento, divisões, abastecimento e ids de etiquetas; sem FK para `lancamento`, que já não existe; cascata com o usuário; expurgo depois de 1 dia |
| `recorrencia` | Lançamento fixo mensal | `fim_competencia` define o encerramento; pausar ou encerrar não altera o que já foi gerado (RN-REC-04) |
| `parcelamento` | Compra parcelada | Guarda o valor da parcela; 2 a 120 parcelas; cancelar preenche `cancelado_em` (ADR-04) |
| `importacao` | Registro de cada importação de planilha | `hash_arquivo` e `mapeamento`/`relatorio` em JSON; o arquivo em si não é guardado |

### Fatura e acertos

| Tabela | Para quê | Pontos de atenção |
|---|---|---|
| `fatura` | Uma fatura importada por meio e competência | Única por (`usuario_id`, `meio_pagamento_id`, `competencia`) e por hash do PDF; o PDF não é guardado (ADR-06) |
| `fatura_item` | Itens extraídos do PDF e o resultado do casamento | `lancamento_id` único: um lançamento casa com no máximo um item; recebeu `usuario_id` desde o baseline 001 |
| `acerto` | Pagamento ou recebimento entre o usuário e um responsável | `sentido` RECEBIDO ou PAGO; o "a receber" é calculado, não gravado |
| `meta_mensal` | Meta da reserva por competência | Em valor **ou** em percentual da receita, nunca os dois (`ck_meta_tipo`) |
| `meta_categoria` | Teto mensal por categoria, por competência em que passa a valer (015, RN-TET-03) | `valor_teto` nulo = sem teto daí em diante; `uq_meta_categoria` (usuário, categoria, competência); a categoria ser do próprio usuário é conferida na aplicação (404, RN-ISO-02); excluir a categoria apaga os tetos |

### Telemetria

| Tabela | Para quê | Pontos de atenção |
|---|---|---|
| `erro_cliente` | Falha do navegador relatada em `POST /api/v1/erros-cliente` (M-14) | **Sem `usuario_id` e sem IP** (rota pública; mínimo necessário, RNF-11). `id` vem do cliente e torna o reenvio idempotente. Campos truncados no teto da coluna; `rota` normalizada (sem query e com `:id`). Expurgo com 30 dias |

### Planos e e-mail (T2-O4)

| Tabela | Para quê | Pontos de atenção |
|---|---|---|
| `plano` | Catálogo (`FUNDADOR`, `GRATUITO`, `PESSOAL`) com `limites` em jsonb | `ux_plano_padrao`: no máximo um plano padrão. Limite ausente = sem limite |
| `assinatura` | Plano, status (`TESTE`, `ATIVA`, `SOMENTE_LEITURA`, `CANCELADA`), `limites_extra`, cortesia (`fim_em`, `plano_apos_fim_id`) e `motivo` | `UNIQUE (usuario_id)`; cascata com o usuário; `CHECK` exige `fim_em` e plano de volta na cortesia |
| `envio_email` | Desfecho de cada envio (convite, redefinição, aviso) | `usuario_id` com `ON DELETE SET NULL`; sem endereço, assunto nem corpo (RNF-09, RNF-11) |

`usuario.email_verificado_em` (E1): quando o e-mail foi provado; as contas existentes e as criadas por convite ou pelo operador ficam preenchidas, o cadastro público (T2-O6) gravará nulo até a confirmação.

Índices novos para a contagem de uso: `ix_lanc_usuario_criado (usuario_id, criado_em)` e `ix_fatura_usuario_importada (usuario_id, importada_em)`.

### Cobrança (T2-O7)

| Tabela | Para quê | Pontos de atenção |
|---|---|---|
| `cobranca` | Cada pagamento do plano: valor, meio, situação e período | Nunca é apagada; `usuario_id` com `ON DELETE SET NULL`; no máximo um Pix pendente por conta |
| `assinatura_gateway` | Assinatura no cartão e o seu estado no Mercado Pago | No máximo uma viva por conta; `usuario_id` com `ON DELETE SET NULL` |
| `configuracao_cobranca` | Linha única: venda ligada, teste e carência | A venda nasce desligada |
| `evento_gateway`, `tarefa_gateway` | Avisos recebidos e pedidos a fazer ao gateway, com nova tentativa | Só ids: o corpo do aviso não é guardado |
| `aviso_cobranca` | Cada e-mail de cobrança, uma vez por conta, tipo e data | Cascata com o usuário |
| `cupom`, `cupom_uso` | Dias a mais de teste e quem já usou | Uso contado com trava |

`plano` ganha `preco_mensal` (nulo = não é vendido) e `funcionalidades` (chave com `false` = bloqueada). `assinatura` ganha `origem`, `gratis_ate`, `pago_ate`, `renovacao_cancelada_em` e `teste_usado_em`; `fim_em` é o resultado deles.

## Colunas reservadas (sem uso no código hoje)

O esquema antecipou recursos que ficaram fora do MVP. Elas existem, mas nada as lê ou grava com efeito:

| Coluna | Recurso previsto |
|---|---|
| `usuario.dois_fatores_ativo`, `usuario.segredo_2fa` | Login em duas etapas (TOTP), fora do MVP |
| `parametro_usuario.usar_llm` | Preferência de leitura de fatura com IA; é gravada, mas nenhum código a consome (ADR-05) |
| `fatura.metodo_extracao` | Aceita `PARSER` ou `LLM`; o código grava sempre `PARSER` |
| `parametro_usuario.pct_meta_reserva` | Substituída por `meta_mensal.pct_receita`; nenhum código lê esta coluna |

## Migrações

| Versão | Conteúdo |
|---|---|
| 001 | Esquema completo (baseline PostgreSQL; consolida as migrações Oracle 001..007, ADR-13) |
| 002 | `token_api` e `lancamento.origem` (ADR-15). Só aditiva |
| 003 | Limites do token de API por usuário em `usuario` (RN-USR-13). Só aditiva |
| 004 | Tabela `erro_cliente` (relatos de falha do navegador, M-14). Só aditiva |
| 005 | `veiculo`, `abastecimento` e `categoria.combustivel` (funcionalidade 8). Só aditiva |
| 006 | Convenção de competência do cartão em `parametro_usuario` (D-09) |
| 007 | `usuario.tokens_validos_apos` e `ix_auditoria_alvo` |
| 008 | `meio_pagamento_id` nulo em `lancamento` e `recorrencia` só para aporte à reserva; `CHECK` por tipo (parcela, conferido). Compatível com a versão anterior; caminho de volta no cabeçalho |
| 009 | Tabela `lancamento_divisao` (FKs compostas `(lancamento_id, usuario_id)` e `(responsavel_id, usuario_id)`, `valor` > 0, única por lançamento e responsável) e visão `lancamento_parte` (uma linha por parte, ou o próprio lançamento se não dividido). Só aditiva; caminho de volta no cabeçalho |
| 010 | Tabelas `etiqueta` e `lancamento_etiqueta` (FKs compostas com `usuario_id`, cascata). Só aditiva; caminho de volta no cabeçalho |
| 011 | `plano`, `assinatura`, `envio_email`, `usuario.email_verificado_em`, índices de contagem de uso e plano `FUNDADOR` para todos os usuários existentes. Só aditiva; caminho de volta no cabeçalho |
| 012 | Abertura controlada do cadastro (ADR-19). Caminho de volta no cabeçalho |
| 013 | Cobrança (ADR-20): tabelas acima e colunas em `plano` e `assinatura`. Só aditiva; caminho de volta no cabeçalho (exporte `cobranca` antes) |
| 014 | Tabela `lancamento_excluido` (C-01, desfazer a exclusão). Só aditiva; caminho de volta no cabeçalho |
| 015 | Tabela `meta_categoria` e `parametro_usuario.teto_por_categoria` (RN-TET). Só aditiva; caminho de volta no cabeçalho |
| 016 | Lembretes de vencimento: tabela `lembrete_enviado` e colunas `lembrar_faturas` e `lembrar_fixos` em `parametro_usuario`. Só aditiva; caminho de volta no cabeçalho |
| 017 | Papéis `SUPORTE` e `FINANCEIRO` nos `CHECK` de `usuario` e `convite` (ADR-21). Nenhuma linha muda; antes de voltar a versão, rebaixe os papéis novos (cabeçalho) |

Regra: nunca edite uma migração já aplicada; crie a próxima.
