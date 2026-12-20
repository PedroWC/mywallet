import { z } from 'zod';
import type { Centavos } from '../dinheiro';

/** Mesmo teto de `idSchema` (int4): id maior viraria erro do banco em vez de 404. */
const ID_MAXIMO = 2_147_483_647;

/** Limites provisórios do código até o `GuardaDeCota` da T2-O4 (decisão 15 da T2-O3). */
export const MAX_ETIQUETAS_POR_LANCAMENTO = 10;
export const MAX_ETIQUETAS_POR_USUARIO = 200;
export const TAMANHO_MAXIMO_ETIQUETA = 40;

export const etiquetaEntradaSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(1, 'Informe o nome da etiqueta.')
    .max(TAMANHO_MAXIMO_ETIQUETA, `Use até ${TAMANHO_MAXIMO_ETIQUETA} caracteres.`),
});
export type EtiquetaEntrada = z.output<typeof etiquetaEntradaSchema>;

/** Etiquetas de um lançamento nas gravações (POST e PUT `/lancamentos`). */
export const etiquetaIdsSchema = z
  .array(z.number().int().positive().max(ID_MAXIMO))
  .max(MAX_ETIQUETAS_POR_LANCAMENTO, `No máximo ${MAX_ETIQUETAS_POR_LANCAMENTO} etiquetas por lançamento.`)
  .refine((a) => new Set(a).size === a.length, 'Etiquetas repetidas.');

export interface EtiquetaDto {
  id: number;
  nome: string;
}

/** `GET /etiquetas`: quantos lançamentos e o total do evento (DESPESA − ESTORNO, valor inteiro, RN-ETQ-03). */
export interface EtiquetaResumoDto extends EtiquetaDto {
  quantidade: number;
  total: Centavos;
}
