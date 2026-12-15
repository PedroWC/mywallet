# ADR-12: Gerar o contrato OpenAPI a partir do código

- **Status:** Aceito
- **Data:** 2026-12-15 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** ADR-02, `docs/api/openapi.json`

## Contexto

A arquitetura previa um contrato OpenAPI, mas ele não existia, e um arquivo escrito à mão sobre 94 rotas ficaria defasado em semanas. As entradas já são schemas zod compartilhados, aplicados pelo próprio servidor.

## Decisão

O contrato é **gerado**: `validar()` (um `zValidator` que registra o schema) liga cada rota ao schema que ela aplica; `gerarOpenApi` lê as rotas registradas no Hono e converte os schemas com `z.toJSONSchema`. O que o código não diz (resumo, status de sucesso, uploads) fica em `catalogo.ts`. O arquivo `docs/api/openapi.json` é versionado e conferido por teste.

## Alternativas consideradas

- **Reescrever as rotas com `@hono/zod-openapi`:** documentação nativa, mas exige reescrever todas as 94 rotas.
- **YAML à mão:** simples, mas envelhece e já tinha envelhecido neste projeto.

## Consequências

**Boas**

- Caminhos, parâmetros, corpos e consultas nunca divergem do servidor.
- O teste falha se uma rota não tiver entrada no catálogo, se sobrar entrada sem rota, se uma rota ficar pública sem querer ou se o arquivo estiver desatualizado.

**Custos e riscos**

- As respostas de sucesso ainda **não têm schema**: os DTOs são interfaces TypeScript, não schemas zod. O contrato aponta para `packages/shared/src/<módulo>/dtos.ts`.
- O catálogo é uma lista a manter; o teste obriga, mas alguém precisa escrever o resumo.
- O `validar()` precisa ser usado em vez do `zValidator` direto (regra da base de código).

## Evidência no código

- `apps/api/src/infra/http/validacao.ts`, `apps/api/src/infra/http/openapi/`
- `bun run openapi` e `bun run openapi:verificar`
