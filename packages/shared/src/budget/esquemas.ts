import { z } from 'zod';
import { competenciaSchema, valorCentavosSchema } from '../ledger/esquemas';

export const resumoMesQuerySchema = z.object({ competencia: competenciaSchema.optional() });

export const metaReservaSchema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('VALOR'), valor: valorCentavosSchema }),
  z.object({
    tipo: z.literal('PERCENTUAL'),
    percentual: z
      .number()
      .int('Use um percentual inteiro.')
      .min(1, 'O percentual mínimo é 1%.')
      .max(100, 'O percentual máximo é 100%.'),
  }),
  z.object({ tipo: z.literal('NENHUMA') }),
]);

export type MetaReservaEntrada = z.infer<typeof metaReservaSchema>;

export const relatorioAnualQuerySchema = z.object({
  ano: z.coerce
    .number({ error: 'Ano inválido.' })
    .int('Ano inválido.')
    .min(2000, 'Ano inválido.')
    .max(2100, 'Ano inválido.'),
});
