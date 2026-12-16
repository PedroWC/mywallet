# Modelo de dados

Banco Oracle 19c ou superior (ADR-11). Fonte da verdade: as migrações em [`db/migrations/`](../db/migrations) (001 a 007). Este documento resume o que elas criam; em caso de divergência, vale o SQL.

## Diagrama

Só as colunas que sustentam as relações e as regras mais importantes. Todas as tabelas financeiras têm `usuario_id`, omitido das caixas para o desenho ficar legível.

```mermaid
erDiagram
    usuario ||--o{ convite : "criado_por (SET NULL)"
    usuario ||--o{ refresh_token : "sessões"
    usuario ||--o{ reset_senha_token : "redefinições"
    usuario ||--|| parametro_usuario : "preferências"
    usuario ||--o{ responsavel : ""
    usuario ||--o{ meio_pagamento : ""
    usuario ||--o{ categoria : ""
    usuario ||--o{ meta_mensal : "meta da reserva"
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
        number id PK
        varchar email UK "minúsculo"
        varchar papel "ADMIN ou USER"
        varchar status "ATIVO ou BLOQUEADO"
        number falhas_login
        timestamp bloqueado_ate
    }
    lancamento {
        number id PK
        varchar tipo "DESPESA RECEITA ESTORNO APORTE_RESERVA"
        date data_lancamento
        date competencia "dia 1 do mês"
        number valor "NUMBER(14,2), maior que 0"
        number meio_pagamento_id FK
        number responsavel_id FK
        number categoria_id FK
        number recorrencia_id FK
        number parcelamento_id FK
        number parcela_numero
        number conferido
    }
    meio_pagamento {
        number id PK
        varchar tipo "CREDITO DEBITO PIX DINHEIRO OUTRO"
        number dia_fechamento
        number dia_vencimento
        varchar emissor
    }
    recorrencia {
        number id PK
        varchar tipo
        number valor_padrao
        number dia_mes
        date inicio_competencia
        date fim_competencia
    }
    parcelamento {
        number id PK
        number valor_parcela
        number total_parcelas "2 a 120"
        date primeira_competencia
        timestamp cancelado_em
    }
    fatura {
        number id PK
        date competencia
        number total_fatura
        varchar status "EM_CONFERENCIA ou FECHADA"
        char hash_arquivo "SHA-256 do PDF"
    }
    fatura_item {
        number id PK
        number fatura_id FK
        number lancamento_id FK "único"
        varchar status "PENDENTE CONFERIDO PROVAVEL ..."
        number valor
    }
    acerto {
        number id PK
        number responsavel_id FK
        varchar sentido "RECEBIDO ou PAGO"
        number valor
    }
```

A tabela `auditoria` não tem chave estrangeira (`ator_id` e `alvo_id` são números soltos), então o registro de uma ação de conta não depende de o usuário continuar existindo. `schema_version` registra as migrações aplicadas.

## Convenções

| Assunto | Regra |
|---|---|
| Chave primária | `id NUMBER GENERATED ALWAYS AS IDENTITY` |
| Dinheiro | `NUMBER(14,2)` no banco; centavos inteiros no domínio e na API (ADR-03) |
| Booleano | `NUMBER(1)` com `CHECK IN (0,1)` |
| Instante | `TIMESTAMP WITH TIME ZONE`, em UTC |
| Data de negócio | `DATE`; competência é sempre o **primeiro dia do mês** (`CHECK ... = TRUNC(..., 'MM')`) |
| Texto | Limite em **caracteres** (`VARCHAR2(n CHAR)`), desde a migração 004 |
| Nomes | Tabelas e colunas em português, snake_case; constraints `pk_`, `fk_`, `uq_`, `ck_`; índices `ix_` e `ux_` |
| Isolamento | Toda tabela financeira tem `usuario_id` com FK `ON DELETE CASCADE` e índice iniciado por ele |
| Tokens | Convite, redefinição e refresh guardados só como SHA-256 em `CHAR(64)` |
| Unicidade sem caixa | Índices funcionais `UPPER(nome)` por usuário (migrações 003 e 004) |
| Unicidade condicional | Índices com `CASE WHEN ... THEN ... END`, porque Oracle ignora linhas com todas as colunas nulas |
| Entre tabelas financeiras | FKs **sem** `CASCADE`: a exclusão de conta remove os filhos antes dos pais, na ordem dos módulos `statement`, `settlement`, `ledger`, `importing`, `budget`, `registry` (`composicao.ts`) |

## Dicionário

### Identidade

| Tabela | Para quê | Pontos de atenção |
|---|---|---|
| `usuario` | Conta, papel, status e bloqueio de login | `email` único e minúsculo; `papel` ADMIN ou USER; `falhas_login` e `bloqueado_ate` sustentam o bloqueio progressivo |
| `convite` | Convite para criar conta (não há cadastro público, D-05) | Token só como hash; `criado_por` vira `NULL` se o admin for excluído (migração 007) |
| `refresh_token` | Sessões abertas | `familia_id` agrupa a rotação; reuso de token revoga a família (ADR-09) |
| `reset_senha_token` | Links de redefinição de senha | Token como hash; uso único |
| `auditoria` | Ações de conta e segurança | Sem dados financeiros (RN-USR-08); `detalhe` é JSON |
| `parametro_usuario` | Preferências: fuso, tolerância de casamento, modo 50/30/20 | Percentuais devem somar 100 (`ck_parametro_pct`) |
| `idempotencia` | Chaves `Idempotency-Key` já vistas | Aponta para o lançamento ou o acerto criado; expurgo diário de chaves com mais de 30 dias |

### Cadastros

| Tabela | Para quê | Pontos de atenção |
|---|---|---|
| `responsavel` | Quem gastou; **sem login** (ADR-10) | No máximo um titular por usuário (`ux_responsavel_titular`); o titular nunca fica inativo |
| `meio_pagamento` | Cartão, débito, Pix, dinheiro | Crédito exige dia de fechamento e de vencimento (`ck_meio_credito`) |
| `categoria` | Classificação do gasto | `grupo_orcamento` só tem efeito com o 50/30/20 ligado |

### Lançamentos

| Tabela | Para quê | Pontos de atenção |
|---|---|---|
| `lancamento` | Despesa, receita, estorno ou aporte na reserva | `valor` > 0; `pago_com_reserva` só em despesa; parcela exige `parcelamento_id` e `parcela_numero` juntos; índices únicos impedem fixo repetido na mesma competência (`ux_lanc_recorrencia_comp`), parcela repetida (`ux_lanc_parcela`) e linha de planilha reimportada (`ux_lanc_chave_importacao`) |
| `recorrencia` | Lançamento fixo mensal | `fim_competencia` define o encerramento; pausar ou encerrar não altera o que já foi gerado (RN-REC-04) |
| `parcelamento` | Compra parcelada | Guarda o valor da parcela; 2 a 120 parcelas; cancelar preenche `cancelado_em` (ADR-04) |
| `importacao` | Registro de cada importação de planilha | `hash_arquivo` e `mapeamento`/`relatorio` em JSON; o arquivo em si não é guardado |

### Fatura e acertos

| Tabela | Para quê | Pontos de atenção |
|---|---|---|
| `fatura` | Uma fatura importada por meio e competência | Única por (`usuario_id`, `meio_pagamento_id`, `competencia`) e por hash do PDF; o PDF não é guardado (ADR-06) |
| `fatura_item` | Itens extraídos do PDF e o resultado do casamento | `lancamento_id` único: um lançamento casa com no máximo um item; recebeu `usuario_id` na migração 006 |
| `acerto` | Pagamento ou recebimento entre o usuário e um responsável | `sentido` RECEBIDO ou PAGO; o "a receber" é calculado, não gravado |
| `meta_mensal` | Meta da reserva por competência | Em valor **ou** em percentual da receita, nunca os dois (`ck_meta_tipo`, migração 007) |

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
| 001 | Esquema inicial |
| 002 | Idempotência do `POST` de lançamento |
| 003 | Nomes únicos sem diferença de caixa |
| 004 | Textos em caracteres, não bytes |
| 005 | Fixos, parcelas e importação (limites em caracteres) |
| 006 | Fatura, conferência e acertos (`usuario_id` em `fatura_item`, idempotência de acerto) |
| 007 | Conta, metas e reserva (`convite.criado_por` anulável, meta em percentual) |

Regra: nunca edite uma migração já aplicada; crie a próxima.
