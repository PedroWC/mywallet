import { zValidator } from '@hono/zod-validator';
import type { MiddlewareHandler } from 'hono';
import type { z } from 'zod';

/** Onde o Hono lê o dado que o schema valida. */
export type AlvoValidacao = 'json' | 'query' | 'param';

export type Validacao = { alvo: AlvoValidacao; schema: z.ZodType };
export type NivelAcesso = 'usuario' | 'admin' | 'token';

const validacoes = new WeakMap<object, Validacao>();
const acessos = new WeakMap<object, NivelAcesso>();

/**
 * `zValidator` que também registra o schema aplicado, para o contrato OpenAPI sair do mesmo schema
 * que o servidor usa (sem segunda lista que envelheça). Mesma assinatura e mesmos tipos do original.
 */
export const validar: typeof zValidator = ((...args: Parameters<typeof zValidator>) => {
  const middleware = zValidator(...args);
  validacoes.set(middleware, { alvo: args[0] as AlvoValidacao, schema: args[1] as z.ZodType });
  return middleware;
}) as typeof zValidator;

/** Marca o middleware que exige sessão (`usuario`), permissão administrativa (`admin`) ou token de API (`token`); lido pelo gerador OpenAPI. */
export function marcarAcesso<M extends MiddlewareHandler>(middleware: M, nivel: NivelAcesso): M {
  acessos.set(middleware, nivel);
  return middleware;
}

/**
 * Registra o schema do corpo de uma rota que lê o JSON à mão (ex.: quando a falha de validação não pode virar
 * 400), só para o contrato OpenAPI sair do mesmo schema. Devolve um middleware que não faz nada.
 */
export function descreverCorpo(schema: z.ZodType): MiddlewareHandler {
  const middleware: MiddlewareHandler = (_c, next) => next();
  validacoes.set(middleware, { alvo: 'json', schema });
  return middleware;
}

export function validacaoDe(handler: unknown): Validacao | undefined {
  return typeof handler === 'function' ? validacoes.get(handler) : undefined;
}

export function acessoDe(handler: unknown): NivelAcesso | undefined {
  return typeof handler === 'function' ? acessos.get(handler) : undefined;
}
