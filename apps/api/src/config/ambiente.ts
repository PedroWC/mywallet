import { z } from 'zod';

const textoOpcional = z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional());

const esquema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    /** Interface de escuta. Vazio = padrão do Bun (0.0.0.0); use `::` se a rede privada do host for só IPv6. */
    HOST: textoOpcional,
    DATABASE_URL: z.string().min(1),
    APP_URL: z.string().min(1).default('http://localhost:5173'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    TZ: z.string().min(1).default('America/Campo_Grande'),
    JWT_SECRET: z.string().min(32),
    SMTP_HOST: textoOpcional,
    SMTP_PORT: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.coerce.number().int().min(1).max(65535).default(587),
    ),
    SMTP_USER: textoOpcional,
    SMTP_PASS: textoOpcional,
    SMTP_FROM: textoOpcional,
    /** Só vale com NODE_ENV=test (e2e): amplia o limite de login por IP. Ver `limiteDeLoginEfetivo`. */
    LIMITE_LOGIN_TESTE: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.coerce.number().int().min(1).optional(),
    ),
    /** Só vale com NODE_ENV=test (e2e): amplia o limite de requisições por usuário. Ver `limiteDeRequisicoesEfetivo`. */
    LIMITE_REQUISICOES_TESTE: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.coerce.number().int().min(1).optional(),
    ),
  })
  .refine((e) => e.SMTP_HOST === undefined || e.SMTP_FROM !== undefined, {
    path: ['SMTP_FROM'],
    message: 'SMTP_FROM é obrigatória quando SMTP_HOST está definido',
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
