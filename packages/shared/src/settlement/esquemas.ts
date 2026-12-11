import { z } from 'zod';
import { dataCivilSchema, valorCentavosSchema } from '../ledger/esquemas';

export const sentidoAcertoSchema = z.enum(['RECEBIDO', 'PAGO']);

export const acertoEntradaSchema = z.object({
  valor: valorCentavosSchema,
  data: dataCivilSchema,
  sentido: sentidoAcertoSchema,
  observacao: z
    .string()
    .trim()
    .max(300, 'A observação pode ter no máximo 300 caracteres.')
    .nullable()
    .transform((v) => (v === '' ? null : v))
    .default(null),
});

export type AcertoEntrada = z.output<typeof acertoEntradaSchema>;
export type SentidoAcerto = z.infer<typeof sentidoAcertoSchema>;
