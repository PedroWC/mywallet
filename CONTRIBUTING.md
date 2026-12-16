# Como contribuir

Antes de tudo: o [README](README.md) explica como rodar o projeto e a [documentação](docs/README.md) é a fonte da verdade das regras. Em dúvida, leia o documento em vez de supor.

## Fluxo

1. Parta da `main` atualizada e crie um branch com o prefixo do tipo da mudança: `feat/`, `fix/`, `docs/`, `refactor/`, `test/` ou `chore/` (ex.: `fix/dependencias-vulneraveis`).
2. Trabalhe por história (HU) ou por tema, em commits pequenos. Mensagens em **português**, no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/): `tipo: o que mudou e por quê` (ex.: `fix: corrige vulnerabilidades altas das dependências`). Uma mensagem como "ajustes" ou "wip" não descreve nada.
3. Abra um **pull request** para a `main`. Cite no texto os IDs que a mudança cobre (HU-, RF-, RN-, UC-, S-) e o que foi testado. A CI precisa passar antes do merge.
4. Não faça push direto na `main`.

## O que rodar antes de abrir o PR

```bash
bun run lint && bun run typecheck && bun run test   # rápido
bun run test:int                                    # exige Docker (Oracle Free via Testcontainers)
bun audit --audit-level=high                        # a CI bloqueia vulnerabilidade alta ou crítica
```

Mudou uma rota da API? Rode `bun run openapi` e inclua o `docs/api/openapi.json` no PR; a suíte falha se ele estiver desatualizado. Use `validar()` (em `apps/api/src/infra/http/validacao.ts`) em vez de `zValidator` direto nas rotas, e acrescente a entrada da rota em `apps/api/src/infra/http/openapi/catalogo.ts`.

Mudou o banco? Crie a próxima migração em `db/migrations/` e **nunca edite uma já aplicada**.

## Definição de pronto

Vem de [`docs/05-historias-de-usuario.md`](docs/05-historias-de-usuario.md):

- critérios de aceitação cobertos por testes automatizados;
- isolamento por usuário testado nos endpoints novos (recurso de outro usuário responde 404);
- textos em pt-BR, com estados vazio, carregando e erro;
- acessibilidade verificada (foco, rótulos, contraste);
- migração versionada e documentação atualizada. Documentação descreve o que o código faz **hoje**; o que ainda não existe fica marcado como planejado.

## Decisões e versões

- Uma decisão difícil de reverter vira um ADR em [`docs/adr/`](docs/adr/README.md).
- Cada marco entregue ganha uma tag `vMAJOR.MINOR.PATCH` e uma entrada no [CHANGELOG](CHANGELOG.md).
