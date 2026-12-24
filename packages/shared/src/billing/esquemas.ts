import { z } from 'zod';
import { idDeTextoSchema } from '../ledger';

export const contratarSchema = z.object({
  planoId: z.number().int().positive(),
  meio: z.enum(['CARTAO', 'PIX'], 'Escolha cartão ou Pix.'),
  /** Só no cartão: o Mercado Pago confere o e-mail de quem paga. Não é guardado. */
  emailPagador: z.email('Informe um e-mail válido.').max(254).optional(),
});

const codigoDeCupom = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{3,30}$/, 'Use de 3 a 30 letras, números ou hífens.');

export const aplicarCupomSchema = z.object({ codigo: codigoDeCupom });

export const criarCupomSchema = z.object({
  codigo: codigoDeCupom,
  dias: z.number().int().min(1, 'De 1 a 90 dias.').max(90, 'De 1 a 90 dias.'),
  validoAte: z.string().datetime({ offset: true }).nullable().default(null),
  maxUsos: z.number().int().min(1).max(100_000).nullable().default(null),
});

export const alterarCupomSchema = z.object({ ativo: z.boolean() });

export const configurarCobrancaSchema = z.object({
  vendaAtiva: z.boolean(),
  diasTeste: z.number().int().min(1, 'De 1 a 90 dias.').max(90, 'De 1 a 90 dias.'),
  planoTesteId: z.number().int().positive().nullable(),
  diasCarencia: z.number().int().min(0, 'De 0 a 30 dias.').max(30, 'De 0 a 30 dias.'),
});

/** Teto alto o bastante para um ano pago de uma vez e baixo o bastante para pegar um zero a mais. */
const VALOR_MAXIMO_DE_COBRANCA = 1_000_000;

export const pagamentoManualSchema = z.object({
  planoId: z.number().int().positive(),
  valorCentavos: z
    .number()
    .int()
    .min(1, 'Informe o valor.')
    .max(VALOR_MAXIMO_DE_COBRANCA, 'Valor alto demais.'),
  recebidoEm: z.string().datetime({ offset: true }),
  observacao: z.string().trim().max(200, 'A observação pode ter no máximo 200 caracteres.').optional(),
});

export const paginaDeCobrancasSchema = z.object({
  antesDe: idDeTextoSchema.optional(),
  limite: z.coerce.number().int().min(1).max(100).default(20),
});

export const cobrancasAdminSchema = paginaDeCobrancasSchema.extend({
  usuarioId: idDeTextoSchema.optional(),
  status: z.enum(['PENDENTE', 'PAGA', 'RECUSADA', 'EXPIRADA', 'ESTORNADA', 'CONTESTADA']).optional(),
});
