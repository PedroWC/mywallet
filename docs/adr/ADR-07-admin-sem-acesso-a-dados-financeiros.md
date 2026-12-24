# ADR-07: O administrador não vê dados financeiros

- **Status:** Aceito
- **Data:** 2026-12-07 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** ADR-09, D-04, RN-USR-08, RN-ISO-01..03, RNF-05

## Contexto

O app guarda a vida financeira de pessoas. Quem administra o servidor ou as contas não precisa ler lançamentos para convidar, bloquear ou excluir usuários.

## Decisão

O papel `ADMIN` só alcança dados de **conta**: usuários, convites, auditoria. Os casos de uso financeiros nunca consultam o papel; só o `usuarioId` que vem do token, e toda consulta filtra por ele. Recurso de outro usuário responde **404**, igual ao inexistente, para não revelar existência.

> **Emenda (2026-12-24, ADR-21, D-14):** a decisão vale igual para `SUPORTE` e `FINANCEIRO`. O link de redefinição de senha só volta para o `ADMIN`, porque quem o tem entra na conta. As métricas do negócio contam lançamentos, sem ler valor nem descrição, e saem só agregadas (RN-MET-01).

## Alternativas consideradas

- **Admin com visão total:** facilita suporte, mas contradiz a premissa de privacidade entre usuários.

## Consequências

**Boas**

- Mesmo um administrador mal-intencionado, ou uma conta de admin roubada, não lê dados financeiros pela API.
- O isolamento é uma propriedade testável em cada endpoint.

**Custos e riscos**

- Suporte a um problema de dado financeiro de um usuário exige que ele mesmo mostre a tela.
- A exclusão de usuário pelo admin remove dados que ele nunca viu (por isso pede confirmação do e-mail).

## Evidência no código

- `apps/api/src/application/caso-de-uso-financeiro.ts` ("nunca olha `papel`")
- `apps/api/src/modules/identity/http/rotas-admin.ts`
- `apps/api/test/integracao/isolamento/` e `apps/api/src/infra/http/openapi/gerar.test.ts` (toda rota `/admin` exige permissão administrativa; só 10 rotas são públicas)
