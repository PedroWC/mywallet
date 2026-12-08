import { z } from 'zod';

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().min(1).default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  TZ: z.string().min(1).default('America/Campo_Grande'),
});

export type Ambiente = z.infer<typeof esquema>;

export function carregarAmbiente(env: Record<string, string | undefined>): Ambiente {
  const r = esquema.safeParse(env);
  if (!r.success) {
    const variaveis = [...new Set(r.error.issues.map((i) => String(i.path[0] ?? '?')))];
    throw new Error(`Variáveis de ambiente inválidas: ${variaveis.join(', ')}`);
  }
  return r.data;
}
