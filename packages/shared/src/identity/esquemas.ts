import { z } from 'zod';
import { idDeTextoSchema } from '../ledger/esquemas';

// Locale pt-BR global: erros de tipo/ausência nunca saem em inglês (vale para api e web).
z.config(z.locales.ptBR());

/** Um endereço só, sem os separadores e delimitadores de lista de destinatários (RFC 5322) nem caracteres invisíveis. */
export const FORMATO_EMAIL =
  /^[^\s@,;:<>()[\]\\"\p{C}]+@[^\s@,;:<>()[\]\\"\p{C}]+\.[^\s@,;:<>()[\]\\"\p{C}]+$/u;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'O e-mail pode ter no máximo 254 caracteres.')
  .regex(FORMATO_EMAIL, 'E-mail inválido.');

export const senhaSchema = z
  .string()
  .min(10, 'A senha precisa ter ao menos 10 caracteres.')
  .max(128, 'A senha pode ter no máximo 128 caracteres.');

export const nomeSchema = z
  .string()
  .trim()
  .min(1, 'Informe o nome.')
  .max(120, 'O nome pode ter no máximo 120 caracteres.');

export const papelSchema = z.enum(['ADMIN', 'SUPORTE', 'FINANCEIRO', 'USER'], 'Papel inválido.');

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

export const metricasQuerySchema = z.object({
  meses: z.coerce.number().int().min(1).max(24).default(6),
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

export const funcionalidadesSchema = z
  .object({
    importacaoPdf: z.boolean().optional(),
    relatorioAnual: z.boolean().optional(),
    tokenApi: z.boolean().optional(),
    modo503020: z.boolean().optional(),
  })
  .strict();

/** Todo ajuste do admin leva motivo; o caso de uso recusa vazio com `MOTIVO_OBRIGATORIO` (RN-PLA-05). */
const motivoSchema = z.string().trim().max(200, 'O motivo pode ter no máximo 200 caracteres.');

export const atualizarPlanoSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome.').max(60, 'O nome pode ter no máximo 60 caracteres.'),
  ativo: z.boolean(),
  padrao: z.boolean(),
  limites: limitesSchema,
  /** Ausentes = não mexer. */
  funcionalidades: funcionalidadesSchema.optional(),
  precoMensalCentavos: z
    .number()
    .int()
    .min(1, 'O preço precisa ser maior que zero.')
    .max(1_000_000, 'Preço alto demais.')
    .nullable()
    .optional(),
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

/** B4: o usuário pede ao admin mais cota; o pedido vira evento de auditoria (sem cobrança até a T2-O7). */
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

/** Versão aceita na tela; ausente ou antiga responde `ACEITE_OBRIGATORIO`, não erro de formato (RN-TER-01). */
const versaoAceitaSchema = z.string().max(20).optional();
/** Ausente responde `CAPTCHA_INVALIDO` (CA-A01). */
const tokenCaptchaSchema = z.string().max(8192).default('');

/**
 * T2-O6 (A4): duas grafias da mesma caixa não podem escapar dos limites nem dos descartáveis: `gmail.com.`, ou
 * letras que o envio converteria para ASCII.
 */
const emailPublicoSchema = emailSchema.regex(/^[\x21-\x7e]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'E-mail inválido.');

/** T2-O6 (A3): só o e-mail e o aceite da política de privacidade. */
export const entrarNaListaDeEsperaSchema = z.object({
  email: emailPublicoSchema,
  versaoPrivacidade: versaoAceitaSchema,
  tokenCaptcha: tokenCaptchaSchema,
});

/** T2-O6 (A1): o pedido leva só o e-mail e os aceites; nome e senha são definidos na confirmação. */
export const solicitarCadastroSchema = entrarNaListaDeEsperaSchema.extend({
  versaoTermos: versaoAceitaSchema,
});

/** `token` malformado responde `TOKEN_INVALIDO`, como o usado e o vencido (CA-U03). */
export const confirmarCadastroSchema = aceitarConviteSchema.extend({ token: z.string().max(200) });

export const aceitarTermosSchema = z.object({
  versaoTermos: versaoAceitaSchema,
  versaoPrivacidade: versaoAceitaSchema,
});

export const MODOS_CADASTRO = ['FECHADO', 'LISTA_DE_ESPERA', 'ABERTO'] as const;

export const configurarCadastroSchema = z.object({
  modo: z.enum(MODOS_CADASTRO, 'Modo inválido.'),
  /** `null` = sem teto. */
  limiteUsuarios: z
    .number({ error: 'Informe um número de contas.' })
    .int('Use um número inteiro.')
    .min(1, 'O teto mínimo é 1 conta.')
    .max(1_000_000, 'O teto máximo é 1.000.000 de contas.')
    .nullable(),
});

export const LOTE_MAXIMO_LISTA_DE_ESPERA = 50;

export const liberarListaDeEsperaSchema = z.object({
  ids: z
    .array(idDeTextoSchema)
    .min(1, 'Escolha ao menos um e-mail.')
    .max(LOTE_MAXIMO_LISTA_DE_ESPERA, `Libere até ${LOTE_MAXIMO_LISTA_DE_ESPERA} por vez.`),
});
