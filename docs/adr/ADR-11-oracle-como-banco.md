# ADR-11: Oracle como banco de dados

- **Status:** Substituído pelo ADR-13
- **Data:** 2026-12-07 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** ADR-02, ADR-03, P-07, `docs/operacao.md`

## Contexto

O banco é Oracle 19c ou superior por premissa do projeto (P-07), por ser o banco de uso corrente de quem mantém o sistema. O registro desta decisão existe para deixar claras as consequências técnicas, não para comparar com outros bancos.

## Decisão

Oracle, com o driver `oracledb` em modo **Thin** (sem Oracle Instant Client), pool único e `autoCommit` desligado. Desenvolvimento e testes usam a imagem `gvenzl/oracle-free` (via Docker Compose e Testcontainers). Migrações SQL numeradas, aplicadas por um executor próprio que registra em `schema_version`. Backup diário com Data Pump.

## Alternativas consideradas

- **PostgreSQL ou SQLite:** mais leves para um app pequeno, mas a premissa do projeto fixa Oracle.

## Consequências

**Boas**

- Recursos úteis ao modelo: índices funcionais e parciais, restrições `CHECK`, `IS JSON`.
- Sem cliente nativo: o driver Thin roda em qualquer imagem Linux.

**Custos e riscos**

- O Oracle Free exige cerca de 3 GiB de memória livre só para subir; o primeiro start leva minutos.
- DDL no Oracle faz commit implícito: se uma migração falha no meio, a recuperação é manual (descrita em `docs/operacao.md`).
- Textos precisam de semântica em caracteres (`VARCHAR2(n CHAR)`), tratada na migração 004.

## Evidência no código

- `db/migrations/` (001 a 007), `apps/api/src/infra/oracle/`
- `docker-compose.yml` (serviços `oracle` e `backup`)
