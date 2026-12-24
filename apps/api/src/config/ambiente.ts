import { z } from 'zod';

const textoOpcional = z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional());

const inteiroComPadrao = (padrao: number) =>
  z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).default(padrao));

const esquema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z.string().min(1),
    APP_URL: z.string().min(1).default('http://localhost:5173'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    TZ: z.string().min(1).default('America/Campo_Grande'),
    JWT_SECRET: z.string().min(32),
    /** Consulta SQL acima disto (ms) vira aviso `consulta lenta` no log (O-03); 0 desliga. */
    CONSULTA_LENTA_MS: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.coerce.number().int().min(0).default(500),
    ),
    SMTP_HOST: textoOpcional,
    SMTP_PORT: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.coerce.number().int().min(1).max(65535).default(587),
    ),
    SMTP_USER: textoOpcional,
    SMTP_PASS: textoOpcional,
    SMTP_FROM: textoOpcional,
    /** T2-O6 (A4): sem as duas chaves o cadastro público não abre (D-12). */
    HCAPTCHA_SITE_KEY: textoOpcional,
    HCAPTCHA_SECRET: textoOpcional,
    /** Só vale com NODE_ENV=test (e2e): serviço falso no lugar do hCaptcha. */
    HCAPTCHA_URL_TESTE: textoOpcional,
    /** T2-O6 (A5): quem responde pelos dados, mostrado nos termos; sem os dois não há termo vigente. */
    TERMOS_CONTROLADOR: textoOpcional,
    TERMOS_CONTATO: textoOpcional,
    /** T2-O7 (ADR-20): sem as duas chaves e os dados de quem vende, a venda não liga (D-13). */
    MP_ACCESS_TOKEN: textoOpcional,
    MP_WEBHOOK_SECRET: textoOpcional,
    /** Só vale com NODE_ENV=test (e2e): gateway falso no lugar da API do Mercado Pago. */
    MP_URL_TESTE: textoOpcional,
    /** Decreto 7.962/2013: mostrados em `/planos`; o contato é `TERMOS_CONTATO`. */
    FORNECEDOR_NOME: textoOpcional,
    FORNECEDOR_DOCUMENTO: textoOpcional,
    FORNECEDOR_ENDERECO: textoOpcional,
    /** Volume com o marcador da cópia externa do backup (só leitura); ausente = o painel alerta. */
    BACKUP_ESTADO_DIR: textoOpcional,
    /** T2-O6 (decisão 14): limites do cadastro público. */
    LIMITE_CADASTRO_IP_HORA: inteiroComPadrao(5),
    LIMITE_CADASTRO_DOMINIO_HORA: inteiroComPadrao(3),
    /** Provedores públicos (gmail.com, outlook.com…), que o teto por domínio travaria. */
    LIMITE_CADASTRO_PROVEDOR_HORA: inteiroComPadrao(60),
    LIMITE_CADASTRO_EMAIL_DIA: inteiroComPadrao(3),
    LIMITE_CONFIRMACAO_IP_HORA: inteiroComPadrao(10),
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
  })
  .refine((e) => (e.HCAPTCHA_SITE_KEY === undefined) === (e.HCAPTCHA_SECRET === undefined), {
    path: ['HCAPTCHA_SECRET'],
    message: 'HCAPTCHA_SITE_KEY e HCAPTCHA_SECRET andam juntas',
  })
  .refine((e) => (e.MP_ACCESS_TOKEN === undefined) === (e.MP_WEBHOOK_SECRET === undefined), {
    path: ['MP_WEBHOOK_SECRET'],
    message: 'MP_ACCESS_TOKEN e MP_WEBHOOK_SECRET andam juntas',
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
