# ADR-13: PostgreSQL como banco de dados

- **Status:** Aceito e implementado; VPS virado em 2026-12-16
- **Data:** 2026-12-16
- **Substitui:** ADR-11
- **Relacionados:** ADR-02, ADR-03, P-07, `docs/operacao.md`

## Contexto

O Oracle Free não cabe com folga no VPS de produção (Hostinger KVM 1: 1 vCPU, cerca de 3,9 GiB de RAM, 48 GB de disco). Medido em 2026-12-16, com o app vazio:

| Recurso | Oracle Free (medido no VPS) | Meta com PostgreSQL | PostgreSQL (medido localmente) | PostgreSQL no VPS |
|---|---|---|---|---|
| RAM do container do banco | 2,26 GiB | menos de 250 MiB | 52 MiB | 50 MiB |
| Imagem do banco | 2,85 GB (`gvenzl/oracle-free:23-slim`) | menos de 400 MB | 310 MB (arm64) | 449 MB (amd64): **acima da meta** |
| Volume de dados vazio | 3,0 GB | menos de 100 MB | 67 MB | 67 MB |
| Início a frio | minutos | segundos | stack inteira saudável em 45 s, com o build | stack saudável em 12 s sem build; 40 s com o build |

A medição local é de 2026-12-16, com o banco recém-criado, em Docker no macOS (arm64). A coluna do VPS foi medida logo depois da virada, com o banco vazio (9 MB). A memória usada no servidor inteiro ficou em 769 MiB de 3,8 GiB. A imagem passou da meta em 49 MB, ainda 6 vezes menor que a do Oracle.

## Decisão

PostgreSQL, com o driver `pg` (node-postgres), pool único e transação explícita por caso de uso (Unit of Work). O Oracle sai por completo, sem suporte a dois bancos. Mantém-se o ADR-02: SQL explícito, bind variables (`$1`, `$2`), sem ORM, mapeamento manual.

Convenções:

- `numeric(14,2)` no banco; o driver devolve string e o mapeador converte para `Centavos` sem ponto flutuante (ADR-03).
- `boolean` no lugar de `NUMBER(1)` com `CHECK`.
- `date` de negócio lido como string `YYYY-MM-DD`; datas de negócio em `America/Campo_Grande`, instantes de auditoria em `timestamptz` (UTC).
- Chaves `integer GENERATED ALWAYS AS IDENTITY`.
- Unicidade por nome mantém `UNIQUE INDEX (usuario_id, UPPER(nome))`, sem `citext`.
- Imagem `postgres:<tag fixa>-alpine`; a tag exata é anotada aqui na implementação. Collation a definir (ICU), validando antes de recorrer a imagem Debian.
- Backup diário com `pg_dump` em formato custom, retenção de 30 dias.

## Alternativas consideradas

- **Ficar no Oracle:** exige um VPS maior; o custo recorrente não se justifica para um app pessoal.
- **SQLite:** o mais leve, mas sem concorrência de escrita entre processos e sem `ALTER` completo; afastaria o app de um modelo cliente-servidor.
- **PostgreSQL com `Bun.SQL`:** nativo e sem dependência, porém mais novo, com API de transação e de erros menos estável. Só será considerado se o `pg` falhar no Bun.

## Consequências

**Boas**

- Menos RAM, disco e tempo de partida; cabe no VPS com folga.
- DDL transacional: migração que falha desfaz tudo, e some a recuperação manual descrita em `docs/operacao.md`.
- `error.constraint` identifica o índice violado, o que simplifica a tradução de erros.

**Custos e riscos**

- Reescrita de 15 repositórios e consultas, mais o harness de testes; a rede de segurança são os 43 testes de integração.
- `''` deixa de ser `NULL`: os textos opcionais foram revisados e as colunas obrigatórias ganharam `CHECK (... <> '')`.
- Datas e `numeric` exigem parsers próprios no driver para não perder dia nem centavo.
- **Exceção ao "nunca edite migração aplicada":** as migrações Oracle 001..007 são substituídas por um único `001_schema.sql` em PostgreSQL. Justificativa: a base de produção está vazia e o Oracle foi removido. As migrações Oracle ficam no histórico do Git e na tag `v-oracle-final`. A partir daí a regra volta a valer.

## Evidência no código

`apps/api/src/infra/postgres/`, `db/migrations/001_schema.sql`, `docker-compose.yml`.
