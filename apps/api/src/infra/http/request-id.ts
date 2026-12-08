import type { MiddlewareHandler } from 'hono';

const FORMATO = /^[A-Za-z0-9-]{8,64}$/;

export function requestId(): MiddlewareHandler {
  return async (c, next) => {
    const recebido = c.req.header('X-Request-Id');
    const id = recebido && FORMATO.test(recebido) ? recebido : crypto.randomUUID();
    c.set('requestId', id);
    c.header('X-Request-Id', id);
    await next();
  };
}
