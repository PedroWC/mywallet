import { z } from 'zod';

// Locale pt-BR global: erros de tipo/ausência nunca saem em inglês (vale para api e web).
z.config(z.locales.ptBR());

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'O e-mail pode ter no máximo 254 caracteres.')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'E-mail inválido.');

export const senhaSchema = z
  .string()
  .min(10, 'A senha precisa ter ao menos 10 caracteres.')
  .max(128, 'A senha pode ter no máximo 128 caracteres.');

export const nomeSchema = z
  .string()
  .trim()
  .min(1, 'Informe o nome.')
  .max(120, 'O nome pode ter no máximo 120 caracteres.');

export const papelSchema = z.enum(['ADMIN', 'USER'], 'Papel inválido.');

export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Link ou código inválido.');

export const loginEntradaSchema = z.object({
  email: emailSchema,
  senha: z.string().min(1, 'Informe a senha.').max(128, 'A senha pode ter no máximo 128 caracteres.'),
});

export const solicitarRedefinicaoSchema = z.object({ email: emailSchema });

export const redefinirSenhaSchema = z.object({
  token: tokenSchema,
  novaSenha: senhaSchema,
});

export const trocarSenhaSchema = z.object({
  senhaAtual: z
    .string()
    .min(1, 'Informe a senha atual.')
    .max(128, 'A senha pode ter no máximo 128 caracteres.'),
  novaSenha: senhaSchema,
});

export const aceitarConviteSchema = z.object({
  nome: nomeSchema,
  senha: senhaSchema,
});

const validadeDiasSchema = z
  .number({ error: 'Informe a validade em dias.' })
  .int('A validade deve ser um número inteiro de dias.')
  .min(1, 'A validade mínima é 1 dia.')
  .max(30, 'A validade máxima é 30 dias.')
  .default(7);

export const criarConviteSchema = z.object({
  email: emailSchema,
  papel: papelSchema.default('USER'),
  validadeDias: validadeDiasSchema,
});

export const reemitirConviteSchema = z.object({ validadeDias: validadeDiasSchema });

export const alterarPapelSchema = z.object({ papel: papelSchema });

const limiteTokenSchema = (max: number) =>
  z
    .number({ error: 'Limite inválido.' })
    .int('Limite inválido.')
    .min(1, 'O limite mínimo é 1.')
    .max(max, `O limite máximo é ${max}.`)
    .nullable();

/** Ajuste individual dos limites do token de API; `null` volta ao padrão do papel (RN-USR-13). */
export const ajustarLimitesTokenSchema = z.object({
  porMinuto: limiteTokenSchema(10_000),
  porDia: limiteTokenSchema(1_000_000),
});

export const painelAdminQuerySchema = z.object({
  dia: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o dia no formato AAAA-MM-DD.')
    .optional(),
});

export const paginacaoSchema = z.object({
  pagina: z.coerce
    .number({ error: 'Página inválida.' })
    .int('Página inválida.')
    .min(1, 'Página inválida.')
    .default(1),
  tamanho: z.coerce
    .number({ error: 'Tamanho de página inválido.' })
    .int('Tamanho de página inválido.')
    .min(1, 'O tamanho mínimo da página é 1.')
    .max(100, 'O tamanho máximo da página é 100.')
    .default(20),
});

const MSG_CONFIRMACAO = 'As senhas não conferem.';

export const aceitarConviteFormSchema = aceitarConviteSchema
  .extend({ confirmacao: z.string() })
  .refine((v) => v.senha === v.confirmacao, {
    message: MSG_CONFIRMACAO,
    path: ['confirmacao'],
  });

export const redefinirSenhaFormSchema = z
  .object({ novaSenha: senhaSchema, confirmacao: z.string() })
  .refine((v) => v.novaSenha === v.confirmacao, {
    message: MSG_CONFIRMACAO,
    path: ['confirmacao'],
  });

export const trocarSenhaFormSchema = trocarSenhaSchema
  .extend({ confirmacao: z.string() })
  .refine((v) => v.novaSenha === v.confirmacao, {
    message: MSG_CONFIRMACAO,
    path: ['confirmacao'],
  });

export const excluirContaSchema = z.object({
  senha: z.string().min(1, 'Informe a senha.').max(128, 'A senha pode ter no máximo 128 caracteres.'),
});

export const excluirUsuarioSchema = z.object({ email: emailSchema });

export const familiaSessaoSchema = z.string().uuid('Sessão inválida.');

/** Espelha `ESCOPOS_TOKEN_API` do domínio da API (um teste garante que as listas coincidem). */
export const ESCOPOS_TOKEN_API = ['lancamentos:criar', 'cadastros:ler'] as const;
export const VALIDADE_MAXIMA_DIAS_TOKEN_API = 365;

export const criarTokenApiSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(1, 'Informe um nome para o token.')
    .max(60, 'O nome pode ter no máximo 60 caracteres.'),
  validadeDias: z
    .number({ error: 'Informe a validade em dias.' })
    .int('A validade deve ser um número inteiro de dias.')
    .min(1, 'A validade mínima é 1 dia.')
    .max(VALIDADE_MAXIMA_DIAS_TOKEN_API, `A validade máxima é ${VALIDADE_MAXIMA_DIAS_TOKEN_API} dias.`),
  escopos: z
    .array(z.enum(ESCOPOS_TOKEN_API, 'Escopo inválido.'))
    .min(1, 'Escolha ao menos uma permissão.')
    .refine((l) => new Set(l).size === l.length, 'Há permissões repetidas.'),
});

const limiteDePlano = z.number().int('Use um número inteiro.').min(0, 'Use zero ou mais.').max(10_000_000);

/** Limites de um plano ou cota extra: só as chaves conhecidas; ausente = sem limite (ADR-18). */
export const limitesSchema = z
  .object({
    lancamentosPorMes: limiteDePlano.optional(),
    faturasPorMes: limiteDePlano.optional(),
    mesesDeHistorico: limiteDePlano.optional(),
    meiosPagamento: limiteDePlano.optional(),
    responsaveis: limiteDePlano.optional(),
    veiculos: limiteDePlano.optional(),
    recorrencias: limiteDePlano.optional(),
    etiquetas: limiteDePlano.optional(),
    tokensApi: limiteDePlano.optional(),
  })
  .strict();

/** Todo ajuste do admin leva motivo; o caso de uso recusa vazio com `MOTIVO_OBRIGATORIO` (RN-PLA-05). */
const motivoSchema = z.string().trim().max(200, 'O motivo pode ter no máximo 200 caracteres.');

export const atualizarPlanoSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome.').max(60, 'O nome pode ter no máximo 60 caracteres.'),
  ativo: z.boolean(),
  padrao: z.boolean(),
  limites: limitesSchema,
  motivo: motivoSchema,
});

export const alterarAssinaturaSchema = z.object({
  planoId: z.number().int().positive(),
  status: z.enum(['TESTE', 'ATIVA', 'SOMENTE_LEITURA', 'CANCELADA'], 'Status inválido.'),
  limitesExtra: limitesSchema,
  /** Cortesia: a conta fica no plano até `ate` e depois volta ao plano de antes (decisão 11). */
  cortesia: z
    .object({ ate: z.string().datetime({ offset: true }).optional() })
    .nullable()
    .optional(),
  motivo: motivoSchema,
});

/** B4: o usuário pede ao admin mais cota; o pedido vira evento de auditoria (sem cobrança até a T2-O6). */
export const solicitarAmpliacaoSchema = z.object({
  recurso: z
    .enum([
      'lancamentosPorMes',
      'faturasPorMes',
      'mesesDeHistorico',
      'meiosPagamento',
      'responsaveis',
      'veiculos',
      'recorrencias',
      'etiquetas',
      'tokensApi',
    ])
    .optional(),
  mensagem: z.string().trim().max(200, 'A mensagem pode ter no máximo 200 caracteres.').optional(),
});
