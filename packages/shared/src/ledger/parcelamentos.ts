import { z } from 'zod';
import type { Centavos } from '../dinheiro';
import type { GrupoOrcamento } from '../registry/dtos';
import type { LancamentoDto } from './dtos';
import { competenciaSchema, dataCivilSchema, idSchema, valorCentavosSchema } from './esquemas';

export const parcelamentoEntradaSchema = z.object({
  estabelecimento: z
    .string()
    .trim()
    .min(1, 'Informe o estabelecimento.')
    .max(200, 'O estabelecimento pode ter no máximo 200 caracteres.'),
  valorParcela: valorCentavosSchema,
  totalParcelas: z
    .number('Use de 2 a 120 parcelas.')
    .int('Use de 2 a 120 parcelas.')
    .min(2, 'Use de 2 a 120 parcelas.')
    .max(120, 'Use de 2 a 120 parcelas.'),
  dataCompra: dataCivilSchema,
  meioPagamentoId: idSchema,
  responsavelId: idSchema,
  categoriaId: idSchema.nullable().default(null),
  primeiraCompetencia: competenciaSchema.nullable().default(null),
});

export const parcelamentoAtualizacaoSchema = z.object({
  valorParcela: valorCentavosSchema,
  responsavelId: idSchema,
  categoriaId: idSchema.nullable(),
});

export const classificarLancamentoSchema = z.object({ categoriaId: idSchema });

export type ParcelamentoForm = z.input<typeof parcelamentoEntradaSchema>;
export type ParcelamentoEntrada = z.output<typeof parcelamentoEntradaSchema>;

export interface ParcelaPreviaDto {
  numero: number;
  total: number;
  competencia: string;
  data: string;
  valor: Centavos;
}

export interface PreviaParcelamentoDto {
  primeiraCompetencia: string;
  valorTotal: Centavos;
  parcelas: ParcelaPreviaDto[];
}

export interface ParcelamentoDto {
  id: number;
  estabelecimento: string;
  valorParcela: Centavos;
  totalParcelas: number;
  /** valorParcela × totalParcelas (RN-PAR-02). */
  valorTotal: Centavos;
  dataCompra: string;
  primeiraCompetencia: string;
  meioPagamento: { id: number; nome: string };
  responsavel: { id: number; nome: string };
  categoria: { id: number; nome: string; grupoOrcamento: GrupoOrcamento | null } | null;
  cancelado: boolean;
  parcelasRestantes: number;
  /** Soma real das parcelas restantes. */
  valorRestante: Centavos;
}

export type ParcelamentoDetalheDto = ParcelamentoDto & { parcelas: LancamentoDto[] };

export interface ParcelasAVencerDto {
  itens: { competencia: string; quantidade: number; total: Centavos }[];
}

/** RN-PAR-05: "estabelecimento n/N". */
export function descricaoComParcela(
  estabelecimento: string,
  parcela: { numero: number; total: number } | null,
): string {
  return parcela ? `${estabelecimento} ${parcela.numero}/${parcela.total}` : estabelecimento;
}
