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

/** RN-TET-02: `null` = sem teto a partir da competência de hoje. */
export const tetoCategoriaSchema = z.object({ valor: valorCentavosSchema.nullable() });
export type TetoCategoriaEntrada = z.infer<typeof tetoCategoriaSchema>;

export const relatorioAnualQuerySchema = z.object({
  ano: z.coerce
    .number({ error: 'Ano inválido.' })
    .int('Ano inválido.')
    .min(2000, 'Ano inválido.')
    .max(2100, 'Ano inválido.'),
});
