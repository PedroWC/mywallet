import type { Context, MiddlewareHandler } from 'hono';

/**
 * RNF-08: uma requisição por vez para cada chave neste processo, por ordem de chegada; assim uma pessoa só não ocupa
 * todas as vagas de uma fila de trabalho pesado. Quem limita quantas esperam é o limite de taxa, que vem antes. Vale
 * para as rotas que dividem a mesma instância do middleware.
 */
export function umaPorVez(chave: (c: Context) => string | null): MiddlewareHandler {
  const ultima = new Map<string, Promise<void>>();
  return async (c, next) => {
    const k = chave(c);
    if (k === null) return next();
    const anterior = ultima.get(k);
    const minha = Promise.withResolvers<void>();
    ultima.set(k, minha.promise);
    await anterior;
    try {
      await next();
    } finally {
      minha.resolve();
      if (ultima.get(k) === minha.promise) ultima.delete(k);
    }
  };
}
