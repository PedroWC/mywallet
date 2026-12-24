# 06 — Arquitetura

## 1. Visão de contexto

```mermaid
flowchart LR
  U[Usuário no celular\nPWA] -->|HTTPS| P[Proxy reverso\nTLS]
  P --> W[Web estática\nReact + Vite]
  P --> A[API\nBun + Hono]
  A --> O[(PostgreSQL 18)]
  A -.->|opcional| S[SMTP]
  A -.->|opcional, opt-in| L[API Anthropic\nfallback de PDF]
  B[Rotina de backup\npg_dump] --> O
```

## 2. Stack

| Camada | Escolha | Motivo |
|---|---|---|
| Linguagem | TypeScript `strict` | Tipos ponta a ponta, mesmo idioma no front e no back |
| Runtime | Bun | Rápido, testes e hash argon2 nativos |
| API | Hono + `@hono/zod-validator` | Leve e tipado. O contrato OpenAPI é gerado das rotas e dos schemas (ADR-12) |
| Banco | PostgreSQL 18, driver `pg` | Leve o bastante para o VPS de produção (ADR-13) |
| Validação | zod, schemas em `packages/shared` | Contrato único entre front e back |
| Front | React 18 + Vite + React Router | PWA leve |
| Estado do servidor | TanStack Query | Cache, repetição e invalidação |
| Formulários | react-hook-form + zod | Validação compartilhada |
| Estilo | Tailwind CSS | Mobile first, tokens consistentes |
| PWA | `vite-plugin-pwa` (Workbox) | Instalação e cache de ativos |
| Autenticação | `jose` (JWT HS256), `Bun.password` (argon2id) | Padrões abertos. TOTP (`otplib`) está **planejado**, fora do MVP |
| PDF | `unpdf` (texto) | Extração sem dependência nativa |
| Planilha | `exceljs` | Leitura do `.xlsx`. Este e o `unpdf` rodam num processo à parte (`infra/isolado`), sem os segredos da API: só um processo pode ser encerrado no meio de uma leitura e devolver a memória na hora |
| Logs | `pino` | JSON estruturado |
| Testes | `bun test`, Playwright, Testcontainers com `postgres:18.7-alpine` | Unidade, integração e ponta a ponta |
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
│  │     ├─ shared-kernel/          # Centavos, Result, erros, relógio, data civil
│  │     ├─ modules/
│  │     │  ├─ identity/            # usuários, convites, sessões
│  │     │  ├─ registry/            # meios, responsáveis, categorias
│  │     │  ├─ ledger/              # lançamentos, recorrências, parcelamentos
│  │     │  ├─ budget/              # visão do mês, 50/30/20, tetos, reserva
│  │     │  ├─ statement/           # fatura, parsers, conferência
│  │     │  ├─ settlement/          # a receber e acertos
│  │     │  ├─ importing/           # planilha xlsx
│  │     │  ├─ billing/             # cobrança dos planos (ADR-20)
│  │     │  └─ lembretes/           # avisos de vencimento por e-mail (RN-LEM)
│  │     └─ infra/
│  │        ├─ http/                # rotas, middlewares, erros, contrato OpenAPI
│  │        ├─ postgres/             # pool, unit of work, migrações
│  │        └─ mail/
│  └─ web/
│     └─ src/
│        ├─ app/                    # rotas, provedores
│        ├─ features/               # uma pasta por módulo de tela
│        ├─ components/             # UI reutilizável
│        └─ lib/                    # cliente HTTP, formatadores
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
├─ infra/             # repositórios SQL, adaptadores
└─ http/              # rotas e DTOs
```

Regra de dependência: `http → application → domain`; `infra → domain`. O domínio não importa nada de fora do `shared-kernel`.

## 4. Módulos e responsabilidades

| Módulo | Responsabilidade | Agregados |
|---|---|---|
| identity | Contas, papéis, convites, sessões, auditoria (2FA planejado) | Usuario, Convite, Sessao |
| registry | Meios de pagamento, responsáveis, categorias, parâmetros | MeioPagamento, Responsavel, Categoria, Parametros |
| ledger | Lançamentos, recorrências, parcelamentos, competência | Lancamento, Recorrencia, Parcelamento |
| budget | Resumo do mês, 50/30/20, tetos por categoria, reserva, metas, relatório anual | Consultas (leitura); escreve só a meta da reserva e os tetos |
| statement | Importação de PDF, extração, casamento, fechamento | Fatura (com FaturaItem) |
| settlement | Saldo a receber e acertos | Acerto |
| importing | Importação da planilha | Importacao |
| billing | Cobrança dos planos, teste, cupom e gateway de pagamento (ADR-20) | Cobranca, AssinaturaGateway, Cupom |
| lembretes | Aviso por e-mail do que vence em 3 dias (RN-LEM); lê `registry`, `statement` e `ledger` pela porta `LeituraParaLembretes`, ligada na raiz de composição, e só escreve `lembrete_enviado`; sem rota própria | (sem agregado; rotina de hora em hora) |
| telemetria | Relatos de falha do navegador (`erro_cliente`, M-14); rota pública, sem usuário nem IP | (sem agregado; só grava) |

Comunicação entre módulos: por interfaces (portas) expostas pela camada de aplicação. `statement` depende de `ledger` pela porta `LancamentoGateway`. `budget` lê os lançamentos por consultas SQL otimizadas e só escreve as próprias metas (`meta_mensal`, `meta_categoria`). As rotinas periódicas de `billing` e `lembretes` usam o agendador comum (`apps/api/src/infra/agendador.ts`).

## 5. Padrões de projeto aplicados

| Padrão | Onde | Finalidade |
|---|---|---|
| Repository | Um por agregado | Isolar o banco do domínio |
| Unit of Work | `infra/postgres` | Transação por caso de uso |
| Strategy | `FaturaParser` (genérico implementado; C6, PicPay, Mercado Pago e LLM **planejados**) | Parser plugável por emissor |
| Strategy | `RegraDeCasamento` (exata, parcela, provável, divergente) | Casamento extensível e testável |
| Strategy | `PoliticaDeOrcamento` (sem modo, 50/30/20) | Modo opcional sem `if` espalhado |
| Factory | `LancamentoFactory`, `ParcelamentoFactory`, `CompetenciaCalculator` | Criar lançamentos válidos |
| Value Object | `Centavos`, `Competencia`, `EmailAddress`, `DiaDoMes` | Invariantes no tipo |
| Result | Retorno dos casos de uso | Erros esperados sem exceção |
| Registry | `ParserRegistry` (hoje com um único leitor, o genérico) | Escolher o parser pelo emissor; pronto para os leitores por emissor (Q-01) |
| Template Method | `BaseUseCase` (autorização, transação, auditoria) | Fluxo comum dos casos de uso |
| Adapter | `MailSender` (`LlmExtractor` **planejado**) | Isolar serviços externos |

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

- Login emite o access token JWT (HS256, 15 min) com `sub`, `papel` e `jti`. O front guarda o token em memória.
- O refresh token é um valor aleatório de 32 bytes, em cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. O banco guarda o hash e a família. Cada uso gera um novo token (rotação). Reuso revoga a família.
- Middleware `autenticar` valida o token e carrega o contexto `{ usuarioId, papel }`.
- Middleware `exigirPermissaoDaRota` protege `/admin/*`: cada rota exige uma permissão do papel, e rota não declarada exige `SISTEMA`, só do `ADMIN` (RN-PAP-01, ADR-21). O caso de uso confere de novo com `exigirPermissao`. Rotas de dados financeiros nunca aceitam `usuarioId` no corpo ou na URL: o contexto vem do token.
- Todo repositório recebe `usuarioId` no construtor do caso de uso e o aplica em cada consulta.
- Proteção contra CSRF: `SameSite=Strict` no cookie de refresh, e o access token vai no cabeçalho `Authorization`.
- Access token tem corte por usuário (M-07): `usuario.tokens_validos_apos` é atualizado em logout, troca e redefinição de senha, encerrar sessões e bloqueio, e o `autenticar` recusa o token com `iat` anterior (resolução de segundos).
- **Contadores no PostgreSQL (E2, ADR-19).** Os limites de taxa (`infra/http/limite-de-taxa.ts`, porta `ContadorDeTaxa`) e o atraso progressivo de login (RN-USR-14) contam na tabela `limite_de_taxa`: valem entre instâncias e sobrevivem ao deploy. A tabela é `UNLOGGED` (uma queda do servidor do banco zera as janelas) e guarda o SHA-256 do IP ou do e-mail, que é pseudônimo. Banco lento (2 s) ou fora do ar: os limites gerais liberam com aviso no log; login e cadastro recusam.

## 9. Tratamento de erros

- Casos de uso retornam `Result<T, ErroDeNegocio>`. Exceções ficam para falhas inesperadas.
- A camada HTTP traduz para RFC 7807 (`application/problem+json`) com `code` estável (ex.: `FATURA_JA_IMPORTADA`).
- 404 único para recurso inexistente ou de outro usuário (RN-ISO-03).
- Falhas inesperadas respondem 500 sem detalhes e registram `request_id`.

## 10. Persistência

- Driver `pg`, pool único. O Unit of Work faz `BEGIN`, executa o caso de uso e faz `COMMIT` ou `ROLLBACK`.
- Uma violação de unicidade ou de chave estrangeira aborta a transação no PostgreSQL: quem precisa continuar depois dela usa `SAVEPOINT` (`comPontoDeSalvamento`) ou `ON CONFLICT`.
- Relatórios e exportação leem um retrato único (`REPEATABLE READ READ ONLY`).
- Mapeamento manual entre linha e agregado (sem ORM), com `Money` convertido de `numeric(14,2)` (texto, sem ponto flutuante) para centavos.
- Migrações: arquivos SQL numerados em `db/migrations`, aplicados por um executor próprio que registra em `schema_version`. Não há `down`: a volta automática do deploy (`docker/deploy/extrato-deploy.sh`) restaura só o código, então cada migração precisa funcionar com a versão anterior da API (expandir, depois contrair; ver `docs/operacao.md`).
- Consultas de leitura do módulo `budget` usam SQL agregado direto, sem passar pelos agregados.

## 11. Implantação

```mermaid
flowchart TB
  subgraph Host["Servidor Linux (Docker Compose)"]
    N[nginx\nTLS + estáticos do front] --> API[api\nBun]
    API --> DB[(postgres)]
    BK[backup\npg_dump diário] --> DB
  end
  Internet --> N
  BK --> Off[(Cópia fora do servidor)]
```

- Serviços: `web` (nginx com os estáticos), `api`, `postgres` e `backup`.
- Variáveis de ambiente: `DATABASE_URL`, `JWT_SECRET`, `APP_URL`, `SMTP_*`, `TZ=America/Campo_Grande`. `ANTHROPIC_API_KEY` e `ANTHROPIC_MODEL` estão reservadas para o fallback com IA (planejado): o compose as repassa, mas a API ainda não as lê.
- Saúde: `/health` (processo vivo) e `/ready` (banco acessível).
- CI: lint, tipos, testes de unidade e integração, build, ponta a ponta (Playwright), varredura de segredos, Lighthouse.

## 12. Decisões de arquitetura (ADR)

Cada decisão tem o próprio arquivo em [`docs/adr/`](adr/README.md), com contexto, alternativas e consequências. Resumo:

| ID | Decisão | Alternativa descartada | Motivo |
|---|---|---|---|
| [ADR-01](adr/ADR-01-monolito-modular.md) | Monólito modular | Microsserviços | Uma pessoa, um banco, custo operacional baixo |
| [ADR-02](adr/ADR-02-sem-orm-sql-explicito.md) | Sem ORM, repositórios com SQL explícito | TypeORM, Prisma | Controle sobre o SQL e as transações |
| [ADR-03](adr/ADR-03-dinheiro-em-centavos-inteiros.md) | Centavos inteiros no domínio | `number` decimal, `decimal.js` | Aritmética exata e simples |
| [ADR-04](adr/ADR-04-parcelas-geradas-de-uma-vez.md) | Parcelas geradas de uma vez | Geração mês a mês | Projeção e consultas simples |
| [ADR-05](adr/ADR-05-pdf-extraido-localmente-ia-opcional.md) | Extração de PDF local; IA como fallback opcional (**planejado**) | IA como caminho principal | Custo, privacidade e determinismo |
| [ADR-06](adr/ADR-06-pdf-descartado-apos-extracao.md) | PDF descartado após a extração | Guardar o arquivo | Minimizar dados sensíveis |
| [ADR-07](adr/ADR-07-admin-sem-acesso-a-dados-financeiros.md) | Administrador sem acesso aos dados financeiros | Administrador com visão total | Privacidade entre usuários |
| [ADR-08](adr/ADR-08-pwa-sem-modo-offline.md) | PWA sem modo offline no MVP | Offline com fila | Substituído pelo ADR-14 |
| [ADR-09](adr/ADR-09-access-token-em-memoria-refresh-em-cookie.md) | Access token em memória e refresh em cookie | Token em `localStorage` | Reduz exposição a XSS |
| [ADR-10](adr/ADR-10-responsavel-e-cadastro-nao-usuario.md) | Responsável como cadastro, não como usuário | Responsável com login | Decisão D-01, escopo menor |
| [ADR-11](adr/ADR-11-oracle-como-banco.md) | Oracle como banco | PostgreSQL, SQLite | Substituído pelo ADR-13 |
| [ADR-12](adr/ADR-12-contrato-openapi-gerado-do-codigo.md) | Contrato OpenAPI gerado do código | YAML à mão, `@hono/zod-openapi` | Não diverge do servidor |
| [ADR-13](adr/ADR-13-postgresql-como-banco.md) | PostgreSQL como banco | Oracle (ADR-11), SQLite | RAM e disco do VPS |
| [ADR-14](adr/ADR-14-fila-offline-de-lancamentos.md) | Fila offline de lançamentos no aparelho | Fila do TanStack Query, Background Sync | Dado no aparelho sem criptografia; chave de idempotência de 30 dias |
| [ADR-15](adr/ADR-15-token-de-api-para-agente-externo.md) | Token de API de poder mínimo para um agente externo | Login com senha no agente, `INSERT` direto no banco, escopo por lista de rotas | Token vazado cria lançamentos até a revogação; limites em memória |
| [ADR-16](adr/ADR-16-telemetria-operacional.md) | Telemetria operacional e imagens publicadas | Serviço externo de erros, nome do caso de uso por parâmetro, build no servidor | Endpoint público de relato; contexto implícito por `AsyncLocalStorage`; pacotes públicos no GHCR |
| [ADR-17](adr/ADR-17-layout-de-computador.md) | Layout de computador com trilho lateral a partir de 1024 px | Barra lateral expandida e colunas (A), coluna de leitura (C), esconder a navegação por CSS | Painel de edição concorre com a edição em célula do 9b; navegação escolhida por `matchMedia` |
| [ADR-21](adr/ADR-21-papeis-administrativos-por-permissao.md) | Papéis administrativos com permissões fixas no código | Permissões no banco, vários papéis por conta | Mudar permissão exige deploy; suporte depende de SMTP |

## 13. Estratégia de testes

| Nível | Alvo | Ferramenta |
|---|---|---|
| Unidade | Domínio: `Money`, competência, regras de casamento, política 50/30/20, parsers com PDFs sintéticos | `bun test` |
| Integração | Repositórios e casos de uso contra PostgreSQL real | Testcontainers |
| Contrato | Schemas zod compartilhados e `docs/api/openapi.json` | `bun test`: falha se o arquivo estiver desatualizado, se uma rota não estiver no catálogo ou se uma rota ficar pública sem querer |
| Isolamento | Cada endpoint com dois usuários: o segundo nunca acessa dados do primeiro | `bun test` |
| Ponta a ponta | Login, lançamento rápido, conferência de fatura | Playwright (viewport 390×844) |
| Acessibilidade | Telas principais | axe |
| Desempenho | Lista do mês e conferência com volume | k6 (**planejado**; ainda não há testes de carga) |
