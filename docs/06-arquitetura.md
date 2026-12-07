# 06 — Arquitetura

## 1. Visão de contexto

```mermaid
flowchart LR
  U[Usuário no celular\nPWA] -->|HTTPS| P[Proxy reverso\nTLS]
  P --> W[Web estática\nReact + Vite]
  P --> A[API\nBun + Hono]
  A --> O[(Oracle 19c+/Free)]
  A -.->|opcional| S[SMTP]
  A -.->|opcional, opt-in| L[API Anthropic\nfallback de PDF]
  B[Rotina de backup\nData Pump] --> O
```

## 2. Stack

| Camada | Escolha | Motivo |
|---|---|---|
| Linguagem | TypeScript `strict` | Tipos ponta a ponta, mesmo idioma no front e no back |
| Runtime | Bun | Rápido, testes e hash argon2 nativos |
| API | Hono + `@hono/zod-validator` + OpenAPI | Leve, tipado, contrato gerado |
| Banco | Oracle, driver `oracledb` (modo Thin) | Banco de uso corrente do projeto, sem Instant Client |
| Validação | zod, schemas em `packages/shared` | Contrato único entre front e back |
| Front | React 18 + Vite + React Router | PWA leve |
| Estado do servidor | TanStack Query | Cache, repetição e invalidação |
| Formulários | react-hook-form + zod | Validação compartilhada |
| Estilo | Tailwind CSS | Mobile first, tokens consistentes |
| PWA | `vite-plugin-pwa` (Workbox) | Instalação e cache de ativos |
| Autenticação | `jose` (JWT), `Bun.password` (argon2id), `otplib` (TOTP) | Padrões abertos |
| PDF | `unpdf` (texto) | Extração sem dependência nativa |
| Planilha | `exceljs` | Leitura do `.xlsx` |
| Logs | `pino` | JSON estruturado |
| Testes | `bun test`, Playwright, Testcontainers com `gvenzl/oracle-free` | Unidade, integração e ponta a ponta |
| Contêineres | Docker Compose | Portabilidade (RNF-27) |

## 3. Estrutura do repositório

```text
extrato/
├─ docs/
├─ apps/
│  ├─ api/
│  │  └─ src/
│  │     ├─ main.ts
│  │     ├─ config/
│  │     ├─ shared-kernel/          # Money, Result, erros, relógio, ids
│  │     ├─ modules/
│  │     │  ├─ identity/            # usuários, convites, sessões
│  │     │  ├─ registry/            # meios, responsáveis, categorias
│  │     │  ├─ ledger/              # lançamentos, recorrências, parcelamentos
│  │     │  ├─ budget/              # visão do mês, 50/30/20, reserva
│  │     │  ├─ statement/           # fatura, parsers, conferência
│  │     │  ├─ settlement/          # a receber e acertos
│  │     │  └─ importing/           # planilha xlsx
│  │     └─ infra/
│  │        ├─ http/                # rotas, middlewares, erros
│  │        ├─ oracle/              # pool, unit of work, migrações
│  │        ├─ mail/
│  │        └─ llm/
│  └─ web/
│     └─ src/
│        ├─ app/                    # rotas, provedores
│        ├─ features/               # uma pasta por módulo de tela
│        ├─ components/             # UI reutilizável
│        ├─ lib/                    # cliente HTTP, formatadores
│        └─ pwa/
├─ packages/
│  └─ shared/                       # schemas zod e tipos de contrato
├─ db/
│  └─ migrations/                   # 001_schema.sql, 002_…
└─ docker/
```

Cada módulo da API segue a mesma estrutura interna:

```text
modules/ledger/
├─ domain/            # entidades, objetos de valor, serviços de domínio, portas (interfaces)
├─ application/       # casos de uso (um arquivo por caso de uso)
├─ infra/             # repositórios Oracle, adaptadores
└─ http/              # rotas e DTOs
```

Regra de dependência: `http → application → domain`; `infra → domain`. O domínio não importa nada de fora do `shared-kernel`.

## 4. Módulos e responsabilidades

| Módulo | Responsabilidade | Agregados |
|---|---|---|
| identity | Contas, papéis, convites, sessões, 2FA, auditoria | Usuario, Convite, Sessao |
| registry | Meios de pagamento, responsáveis, categorias, parâmetros | MeioPagamento, Responsavel, Categoria, Parametros |
| ledger | Lançamentos, recorrências, parcelamentos, competência | Lancamento, Recorrencia, Parcelamento |
| budget | Resumo do mês, 50/30/20, reserva, metas, relatório anual | Consultas (leitura) |
| statement | Importação de PDF, extração, casamento, fechamento | Fatura (com FaturaItem) |
| settlement | Saldo a receber e acertos | Acerto |
| importing | Importação da planilha | Importacao |

Comunicação entre módulos: por interfaces (portas) expostas pela camada de aplicação. `statement` depende de `ledger` pela porta `LancamentoGateway`. `budget` só lê, por consultas SQL otimizadas.

## 5. Padrões de projeto aplicados

| Padrão | Onde | Finalidade |
|---|---|---|
| Repository | Um por agregado | Isolar o Oracle do domínio |
| Unit of Work | `infra/oracle` | Transação por caso de uso |
| Strategy | `FaturaParser` (C6, PicPay, Mercado Pago, genérico, LLM) | Parser plugável por emissor |
| Strategy | `RegraDeCasamento` (exata, parcela, provável, divergente) | Casamento extensível e testável |
| Strategy | `PoliticaDeOrcamento` (sem modo, 50/30/20) | Modo opcional sem `if` espalhado |
| Factory | `LancamentoFactory`, `ParcelamentoFactory`, `CompetenciaCalculator` | Criar lançamentos válidos |
| Specification | Filtros de listagem | Combinar critérios de consulta |
| Value Object | `Money`, `Competencia`, `EmailAddress`, `DiaDoMes` | Invariantes no tipo |
| Result | Retorno dos casos de uso | Erros esperados sem exceção |
| Registry | `ParserRegistry` | Escolher o parser pelo emissor |
| Template Method | `BaseUseCase` (autorização, transação, auditoria) | Fluxo comum dos casos de uso |
| Adapter | `MailSender`, `LlmExtractor` | Isolar serviços externos |

## 6. Contratos centrais (TypeScript)

```ts
export type Centavos = number;

export interface ItemExtraido {
  readonly data: string;
  readonly descricao: string;
  readonly valor: Centavos;
  readonly parcelaNumero: number | null;
  readonly parcelaTotal: number | null;
  readonly categoriaItem: 'COMPRA' | 'ESTORNO' | 'PAGAMENTO' | 'ENCARGO' | 'ANUIDADE' | 'OUTRO';
}

export interface FaturaExtraida {
  readonly emissor: string;
  readonly totalFatura: Centavos;
  readonly dataFechamento: string | null;
  readonly dataVencimento: string | null;
  readonly itens: readonly ItemExtraido[];
}

export interface FaturaParser {
  readonly emissor: string;
  suporta(texto: string): boolean;
  extrair(texto: string): FaturaExtraida;
}

export interface RegraDeCasamento {
  readonly nome: string;
  readonly prioridade: number;
  tentar(item: ItemFatura, candidatos: readonly LancamentoCandidato[], contexto: ContextoCasamento): Casamento | null;
}

export interface Casamento {
  readonly lancamentoId: number;
  readonly status: 'CONFERIDO' | 'PROVAVEL' | 'DIVERGENTE';
  readonly pontuacao: number;
}

export interface ContextoCasamento {
  readonly toleranciaDias: number;
  readonly similaridadeMinima: number;
}

export interface ItemFatura {
  readonly id: number;
  readonly data: string;
  readonly descricao: string;
  readonly valor: Centavos;
  readonly parcelaNumero: number | null;
}

export interface LancamentoCandidato {
  readonly id: number;
  readonly data: string;
  readonly estabelecimento: string;
  readonly valor: Centavos;
  readonly parcelamentoId: number | null;
  readonly parcelaNumero: number | null;
}

export interface PoliticaDeOrcamento {
  limites(receitas: Centavos): readonly LimiteDeGrupo[] | null;
}

export interface LimiteDeGrupo {
  readonly grupo: 'NECESSIDADES' | 'DESEJOS' | 'POUPANCA_DIVIDAS';
  readonly limite: Centavos;
}
```

## 7. Algoritmo de casamento

```text
entrada: itens da fatura, lançamentos candidatos (RN-FAT-04), tolerância T
1. marcar PAGAMENTO e saldo anterior como IGNORADO
2. marcar duplicados (data+descrição+valor repetidos) exceto o primeiro
3. para cada regra em ordem de prioridade [exata, parcela, provável, divergente]:
     para cada item ainda sem vínculo:
        casamento = regra.tentar(item, candidatos livres)
        se existe: vincular (um para um) e remover o candidato
4. itens sem vínculo → SO_NA_FATURA
5. candidatos sem vínculo → lista "não apareceu na fatura"
```

Similaridade de descrição: normalização (minúsculas, sem acento, sem pontuação, sem números de parcela) e coeficiente de Sørensen-Dice sobre bigramas.
Pontuação: `0,6·valor + 0,25·data + 0,15·descrição`, usada só para desempate dentro da mesma regra.

## 8. Autenticação e autorização

- Login emite o access token JWT (HS256 ou EdDSA, 15 min) com `sub`, `papel` e `jti`. O front guarda o token em memória.
- O refresh token é um valor aleatório de 32 bytes, em cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. O banco guarda o hash e a família. Cada uso gera um novo token (rotação). Reuso revoga a família.
- Middleware `autenticar` valida o token e carrega o contexto `{ usuarioId, papel }`.
- Middleware `exigirPapel('ADMIN')` protege `/admin/*`. Rotas de dados financeiros nunca aceitam `usuarioId` no corpo ou na URL: o contexto vem do token.
- Todo repositório recebe `usuarioId` no construtor do caso de uso e o aplica em cada consulta.
- Proteção contra CSRF: `SameSite=Strict` no cookie de refresh, e o access token vai no cabeçalho `Authorization`.

## 9. Tratamento de erros

- Casos de uso retornam `Result<T, ErroDeNegocio>`. Exceções ficam para falhas inesperadas.
- A camada HTTP traduz para RFC 7807 (`application/problem+json`) com `code` estável (ex.: `FATURA_JA_IMPORTADA`).
- 404 único para recurso inexistente ou de outro usuário (RN-ISO-03).
- Falhas inesperadas respondem 500 sem detalhes e registram `request_id`.

## 10. Persistência

- `oracledb` em modo Thin, pool único, `autoCommit` desligado. O Unit of Work abre a transação, executa o caso de uso e confirma ou desfaz.
- Mapeamento manual entre linha e agregado (sem ORM), com `Money` convertido de `NUMBER(14,2)` para centavos.
- Migrações: arquivos SQL numerados em `db/migrations`, aplicados por um executor próprio que registra em `schema_version`.
- Consultas de leitura do módulo `budget` usam SQL agregado direto, sem passar pelos agregados.

## 11. Implantação

```mermaid
flowchart TB
  subgraph Host["Servidor Linux (Docker Compose)"]
    N[nginx\nTLS + estáticos do front] --> API[api\nBun]
    API --> DB[(oracle-free)]
    BK[backup\nData Pump + cron] --> DB
  end
  Internet --> N
  BK --> Off[(Cópia fora do servidor)]
```

- Serviços: `web` (nginx com os estáticos), `api`, `oracle` (imagem Free) e `backup`.
- Variáveis de ambiente: `DATABASE_URL`, `JWT_SECRET`, `APP_URL`, `SMTP_*`, `ANTHROPIC_API_KEY` (opcional), `ANTHROPIC_MODEL`, `TZ=America/Campo_Grande`.
- Saúde: `/health` (processo vivo) e `/ready` (banco acessível).
- CI: lint, tipos, testes de unidade e integração, build, varredura de segredos, Lighthouse.

## 12. Decisões de arquitetura (ADR resumidos)

| ID | Decisão | Alternativa descartada | Motivo |
|---|---|---|---|
| ADR-01 | Monólito modular | Microsserviços | Um desenvolvedor, um banco, custo operacional baixo |
| ADR-02 | Sem ORM, repositórios com SQL explícito | TypeORM, Prisma (sem suporte maduro a Oracle) | Controle sobre SQL Oracle e transações |
| ADR-03 | Centavos inteiros no domínio | `number` decimal, `decimal.js` | Aritmética exata e simples |
| ADR-04 | Parcelas geradas de uma vez | Geração mês a mês | Projeção e consultas simples |
| ADR-05 | Extração de PDF local primeiro, LLM como fallback opt-in | LLM como caminho principal | Custo, privacidade e determinismo |
| ADR-06 | PDF descartado após a extração | Guardar o arquivo | Minimizar dados sensíveis |
| ADR-07 | Administrador sem acesso aos dados financeiros | Administrador com visão total | Privacidade entre usuários |
| ADR-08 | PWA sem modo offline no MVP | Offline com fila | Complexidade de conflitos; avaliar depois (RF-LAN-13) |
| ADR-09 | Access token em memória e refresh em cookie | Token em `localStorage` | Reduz exposição a XSS |
| ADR-10 | Responsável como cadastro, não como usuário | Responsável com login | Decisão D-01, escopo menor |

## 13. Estratégia de testes

| Nível | Alvo | Ferramenta |
|---|---|---|
| Unidade | Domínio: `Money`, competência, regras de casamento, política 50/30/20, parsers com PDFs sintéticos | `bun test` |
| Integração | Repositórios e casos de uso contra Oracle real | Testcontainers |
| Contrato | Schemas compartilhados e OpenAPI | zod + testes de snapshot |
| Isolamento | Cada endpoint com dois usuários: o segundo nunca acessa dados do primeiro | `bun test` |
| Ponta a ponta | Login, lançamento rápido, conferência de fatura | Playwright (viewport 390×844) |
| Acessibilidade | Telas principais | axe |
| Desempenho | Lista do mês e conferência com volume | k6 |
