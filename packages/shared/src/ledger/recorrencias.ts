import { z } from 'zod';
import type { Centavos } from '../dinheiro';
import type { GrupoOrcamento } from '../registry/dtos';
import { diaSchema } from '../registry/esquemas';
import { competenciaSchema, idSchema, valorCentavosSchema } from './esquemas';

export const tipoRecorrenciaSchema = z.enum(['DESPESA', 'RECEITA', 'APORTE_RESERVA']);

export const recorrenciaEntradaSchema = z
  .object({
    descricao: z
      .string()
      .trim()
      .min(1, 'Informe a descrição.')
      .max(120, 'A descrição pode ter no máximo 120 caracteres.'),
    estabelecimento: z
      .string()
      .trim()
      .min(1, 'Informe o estabelecimento.')
      .max(200, 'O estabelecimento pode ter no máximo 200 caracteres.')
      .optional(),
    tipo: tipoRecorrenciaSchema.default('DESPESA'),
    valorPadrao: valorCentavosSchema,
    valorVariavel: z.boolean().default(false),
    diaMes: diaSchema,
    meioPagamentoId: idSchema,
    responsavelId: idSchema,
    categoriaId: idSchema.nullable().default(null),
    inicioCompetencia: competenciaSchema,
  })
  .transform((v) => ({ ...v, estabelecimento: v.estabelecimento ?? v.descricao }));

export const encerrarRecorrenciaSchema = z.object({ fimCompetencia: competenciaSchema });

export type TipoRecorrencia = z.infer<typeof tipoRecorrenciaSchema>;
export type SituacaoRecorrencia = 'ATIVA' | 'PAUSADA' | 'ENCERRADA';
export type RecorrenciaForm = z.input<typeof recorrenciaEntradaSchema>;
export type RecorrenciaEntrada = z.output<typeof recorrenciaEntradaSchema>;

export interface RecorrenciaDto {
  id: number;
  descricao: string;
  estabelecimento: string;
  tipo: TipoRecorrencia;
  valorPadrao: Centavos;
  valorVariavel: boolean;
  diaMes: number;
  meioPagamento: { id: number; nome: string };
  responsavel: { id: number; nome: string };
  categoria: { id: number; nome: string; grupoOrcamento: GrupoOrcamento | null } | null;
  ativa: boolean;
  inicioCompetencia: string;
  fimCompetencia: string | null;
  situacao: SituacaoRecorrencia;
}

export interface ItemPreviaGeracaoDto {
  recorrenciaId: number;
  descricao: string;
  data: string;
  valor: Centavos;
  valorVariavel: boolean;
  jaGerado: boolean;
}

export interface PreviaGeracaoDto {
  competencia: string;
  itens: ItemPreviaGeracaoDto[];
}

export interface ResultadoGeracaoDto {
  competencia: string;
  criados: number;
  jaExistentes: number;
}
