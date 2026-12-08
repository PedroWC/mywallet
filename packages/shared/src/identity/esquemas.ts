import { z } from 'zod';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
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

export const papelSchema = z.enum(['ADMIN', 'USER']);

export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const loginEntradaSchema = z.object({
  email: emailSchema,
  senha: z.string().min(1, 'Informe a senha.').max(128),
});

export const solicitarRedefinicaoSchema = z.object({ email: emailSchema });

export const redefinirSenhaSchema = z.object({
  token: tokenSchema,
  novaSenha: senhaSchema,
});

export const trocarSenhaSchema = z.object({
  senhaAtual: z.string().min(1, 'Informe a senha atual.').max(128),
  novaSenha: senhaSchema,
});

export const aceitarConviteSchema = z.object({
  nome: nomeSchema,
  senha: senhaSchema,
});

const validadeDiasSchema = z.number().int().min(1).max(30).default(7);

export const criarConviteSchema = z.object({
  email: emailSchema,
  papel: papelSchema.default('USER'),
  validadeDias: validadeDiasSchema,
});

export const reemitirConviteSchema = z.object({ validadeDias: validadeDiasSchema });

export const alterarPapelSchema = z.object({ papel: papelSchema });

export const paginacaoSchema = z.object({
  pagina: z.coerce.number().int().min(1).default(1),
  tamanho: z.coerce.number().int().min(1).max(100).default(20),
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
