# ADR-02: Repositórios com SQL explícito, sem ORM

- **Status:** Aceito
- **Data:** 2026-12-07 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** ADR-01, ADR-03, ADR-11

## Contexto

O banco é PostgreSQL (ADR-13; na decisão original, Oracle, ADR-11) e o sistema depende de comportamentos que um ORM esconderia: transação única por caso de uso, travas de linha, índices funcionais e parciais (`upper(nome)`, `WHERE ...`), datas de negócio sem fuso e conversão exata de `numeric(14,2)`. Os ORMs do ecossistema TypeScript avaliados na época tinham suporte limitado a Oracle, o banco da época.

## Decisão

SQL escrito à mão em repositórios por agregado, só com **bind variables**, com mapeamento manual entre linha e objeto. Datas de negócio entram como `TO_DATE(:x, 'YYYY-MM-DD')` e saem como `TO_CHAR(col, 'YYYY-MM-DD')`. Cada caso de uso roda numa transação do Unit of Work; `commit` e `rollback` só acontecem lá.

## Alternativas consideradas

- **TypeORM ou Prisma:** menos código repetitivo, mas pouco controle sobre SQL e transação.
- **Query builder (Knex):** meio-termo, mas ainda esconde o SQL das consultas agregadas do orçamento.

## Consequências

**Boas**

- O SQL é revisável e testável contra um PostgreSQL real (Testcontainers).
- Sem injeção por construção: nada concatena valor em SQL.
- Consultas de leitura do `budget` podem ser agregadas à mão, com plano de execução conferido.

**Custos e riscos**

- Mais código de mapeamento e mais SQL para manter.
- Mudança de coluna exige tocar repositório, mapeador e teste.
- Trocar de banco no futuro significa reescrever os repositórios (`infra/`), mas o domínio e a aplicação não mudam.

## Evidência no código

- `apps/api/src/infra/postgres/` (`conexao.ts`, `pool.ts`, `unit-of-work.ts`, `migrador.ts`)
- `apps/api/src/modules/*/infra/*-repositorio-postgres.ts`
- `apps/api/test/integracao/` (testes contra PostgreSQL real)
