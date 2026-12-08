# Documentação do app de orçamento pessoal

Nome provisório: **Extrato**. App web mobile (PWA) que substitui a planilha `extrato_cartao.xlsx`.

## Índice

| Arquivo | Conteúdo |
|---|---|
| [00-visao-geral.md](00-visao-geral.md) | Contexto, objetivo, escopo, perfis, glossário, mapa planilha → app, premissas e questões em aberto |
| [01-requisitos-funcionais.md](01-requisitos-funcionais.md) | Requisitos funcionais por módulo, com prioridade |
| [02-requisitos-nao-funcionais.md](02-requisitos-nao-funcionais.md) | Segurança, desempenho, usabilidade, operação |
| [03-regras-de-negocio.md](03-regras-de-negocio.md) | Regras de negócio numeradas (competência, conferência, reserva, a receber, acesso) |
| [04-casos-de-uso.md](04-casos-de-uso.md) | Casos de uso com fluxos principal, alternativos e exceções |
| [05-historias-de-usuario.md](05-historias-de-usuario.md) | Histórias completas com critérios de aceitação |
| [06-arquitetura.md](06-arquitetura.md) | Stack, camadas, módulos, padrões, segurança, implantação, decisões |
| [07-fluxos.md](07-fluxos.md) | Diagramas Mermaid dos fluxos principais |
| [08-telas.md](08-telas.md) | Mapa de navegação, telas, estados e wireframes |
| [09-modelo-de-dados.md](09-modelo-de-dados.md) | Diagrama ER e dicionário de dados (Oracle) |
| [10-api.md](10-api.md) | Contrato da API REST |
| [11-plano-de-entrega.md](11-plano-de-entrega.md) | Fases, backlog, definição de pronto, riscos |
| [db/migrations/001_schema.sql](../db/migrations/001_schema.sql) | DDL Oracle completo |

## Ordem de leitura

00 → 03 → 05 → 04 → 06 → 09 → 10 → 08 → 07 → 11.

## Convenções

- IDs: `RF-` requisito funcional, `RNF-` não funcional, `RN-` regra de negócio, `UC-` caso de uso, `HU-` história, `S-` tela, `Q-` questão em aberto, `P-` premissa, `D-` decisão.
- Prioridade MoSCoW: **M** (deve), **S** (deveria), **C** (poderia), **W** (fora do MVP).
- Valores monetários: `NUMBER(14,2)` no banco, centavos inteiros na API e no domínio.
- Datas de negócio em `America/Campo_Grande`. Instantes de auditoria em UTC.
- Textos de interface e documentos em português do Brasil.
