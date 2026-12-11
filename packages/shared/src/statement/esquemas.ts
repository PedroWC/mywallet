import { z } from 'zod';
import { competenciaSchema, idSchema } from '../ledger/esquemas';

export const TAMANHO_MAXIMO_PDF = 10 * 1024 * 1024;
export const PAGINAS_MAXIMAS_PDF = 50;

/** Campos de texto do multipart da importação da fatura (chegam sempre como string). */
export const camposImportacaoFaturaSchema = z.object({
  meioPagamentoId: z.coerce.number().pipe(idSchema),
  competencia: competenciaSchema,
  substituir: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  senha: z.string().min(1).max(128).optional(),
});

const textoOpcional = (max: number, mensagem: string) =>
  z
    .string()
    .trim()
    .max(max, mensagem)
    .nullable()
    .transform((v) => (v === '' ? null : v))
    .default(null);

export const acaoItemSchema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('CONFIRMAR') }),
  z.object({ acao: z.literal('VINCULAR'), lancamentoId: idSchema }),
  z.object({
    acao: z.literal('CRIAR_LANCAMENTO'),
    responsavelId: idSchema,
    categoriaId: idSchema.nullable().default(null),
    estabelecimento: z.string().trim().min(1).max(200).optional(),
    observacao: textoOpcional(500, 'A observação pode ter no máximo 500 caracteres.'),
  }),
  z.object({
    acao: z.literal('AJUSTAR'),
    campos: z
      .array(z.enum(['VALOR', 'DATA']))
      .min(1)
      .max(2),
  }),
  z.object({
    acao: z.literal('IGNORAR'),
    nota: textoOpcional(300, 'A nota pode ter no máximo 300 caracteres.'),
  }),
  z.object({ acao: z.literal('DESFAZER') }),
]);

export const fecharFaturaSchema = z.object({
  nota: textoOpcional(500, 'A nota pode ter no máximo 500 caracteres.'),
});

export type CamposImportacaoFatura = z.output<typeof camposImportacaoFaturaSchema>;
export type AcaoItem = z.output<typeof acaoItemSchema>;
export type FecharFaturaEntrada = z.output<typeof fecharFaturaSchema>;
