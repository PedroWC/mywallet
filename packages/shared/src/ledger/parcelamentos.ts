import { z } from 'zod';
import type { Centavos } from '../dinheiro';
import type { GrupoOrcamento } from '../registry/dtos';
import type { LancamentoDto } from './dtos';
import {
  competenciaSchema,
  dataCivilSchema,
  estabelecimentoSchema,
  idSchema,
  valorCentavosSchema,
} from './esquemas';

export const parcelamentoEntradaSchema = z.object({
  estabelecimento: estabelecimentoSchema,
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

/** #2: projeção dos próximos meses; de 3 a 12 (padrão 6). */
export const projecaoQuerySchema = z.object({
  meses: z.coerce
    .number({ error: 'Informe de 3 a 12 meses.' })
    .int('Informe de 3 a 12 meses.')
    .min(3, 'Informe de 3 a 12 meses.')
    .max(12, 'Informe de 3 a 12 meses.')
    .default(6),
});

export interface MesProjetadoDto {
  competencia: string;
  parcelas: Centavos;
  fixosDespesa: Centavos;
  fixosReceita: Centavos;
  comprometido: Centavos;
  /** Receita fixa − comprometido; pode ser negativa. */
  sobra: Centavos;
}

export interface ProjecaoDto {
  meses: MesProjetadoDto[];
  /** Sempre `true`: é uma estimativa (fixo variável usa o último valor). */
  estimativa: true;
}
