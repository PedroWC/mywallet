import type { MiddlewareHandler } from 'hono';

/** Escopos que um módulo pode exigir de um token de API (espelha o domínio de `identity`). */
export type EscopoDeAgente = 'lancamentos:criar' | 'cadastros:ler';

/** Middleware de `identity` que autentica o token de API e confere o escopo; só as rotas de `/agente` o usam. */
export type AutenticadoPorToken = (escopo: EscopoDeAgente) => MiddlewareHandler;
