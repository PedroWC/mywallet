# ADR-09: Access token em memória e refresh token em cookie HttpOnly

- **Status:** Aceito
- **Data:** 2026-12-07 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** ADR-07, RNF-03, RNF-06

## Contexto

A API é consumida por uma SPA. Guardar um token de longa duração em `localStorage` o expõe a qualquer script injetado (XSS).

## Decisão

- **Access token:** JWT HS256 de 15 minutos, guardado só em memória do navegador, enviado em `Authorization: Bearer`.
- **Refresh token:** valor aleatório de 256 bits em cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. O banco guarda só o hash e a família. Cada uso rotaciona o token; reutilizar um token já trocado revoga a família inteira.
- Papel e status do usuário são lidos do banco a cada requisição, então bloquear alguém vale já na próxima chamada.

## Alternativas consideradas

- **Token em `localStorage`:** simples, mas legível por XSS.
- **Sessão só por cookie:** exigiria proteção CSRF em todas as rotas de escrita.

## Consequências

**Boas**

- Um XSS não consegue ler o refresh token; o cookie `SameSite=Strict` limita o CSRF ao único endpoint que o usa.
- Roubo de um refresh token é detectado no reuso.

**Custos e riscos**

- Recarregar a página exige um `POST /auth/refresh` para recuperar o access token.
- Duas abas renovando ao mesmo tempo podem disparar a detecção de reuso e derrubar a sessão (aceito).
- Só HS256 está implementado; o `docs/06` chegou a citar EdDSA como alternativa, sem uso.

## Evidência no código

- `apps/api/src/modules/identity/infra/jwt-jose.ts` (HS256, `exp`/`sub`/`jti`)
- `apps/api/src/modules/identity/http/cookie-refresh.ts`
