import type { Context } from 'hono';

/** IP do cliente resolvido pelo nginx (set_real_ip_from); só confiamos em X-Real-IP. */
export function ipDoCliente(c: Context): string | null {
  const valor = c.req.header('X-Real-IP')?.trim();
  return valor ? valor : null;
}
