import { z } from 'zod';
import type { Centavos } from '../dinheiro';
import type { GrupoOrcamento } from '../registry/dtos';
import { diaSchema } from '../registry/esquemas';
import {
  competenciaSchema,
  estabelecimentoSchema,
  idSchema,
  MENSAGEM_ESTABELECIMENTO,
  temEstabelecimento,
  valorCentavosSchema,
} from './esquemas';

export const tipoRecorrenciaSchema = z.enum(['DESPESA', 'RECEITA', 'APORTE_RESERVA']);

export const recorrenciaEntradaSchema = z
  .object({
    descricao: z
      .string()
      .trim()
      .min(1, 'Informe a descrição.')
      .max(120, 'A descrição pode ter no máximo 120 caracteres.'),
    estabelecimento: estabelecimentoSchema.optional(),
    tipo: tipoRecorrenciaSchema.default('DESPESA'),
    valorPadrao: valorCentavosSchema,
    valorVariavel: z.boolean().default(false),
    diaMes: diaSchema,
    meioPagamentoId: idSchema.nullable().default(null),
    responsavelId: idSchema,
    categoriaId: idSchema.nullable().default(null),
    inicioCompetencia: competenciaSchema,
  })
  .superRefine((v, ctx) => {
    if (v.tipo !== 'APORTE_RESERVA' && v.meioPagamentoId === null) {
      ctx.addIssue({ code: 'custom', path: ['meioPagamentoId'], message: 'Escolha o meio de pagamento.' });
    }
    // Sem estabelecimento, a descrição vira o estabelecimento: precisa identificar algo também.
    if (v.estabelecimento === undefined && !temEstabelecimento(v.descricao)) {
      ctx.addIssue({ code: 'custom', path: ['estabelecimento'], message: MENSAGEM_ESTABELECIMENTO });
    }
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
  /** Nulo só no fixo de aporte à reserva. */
  meioPagamento: { id: number; nome: string } | null;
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

/** RN-REC: fixos e parcelas só são gerados até 12 meses à frente da competência atual (API e web). */
export const LIMITE_MESES_GERACAO = 12;

/** #5: despesa avulsa que se repete todo mês e pode virar fixo. */
export interface SugestaoDeFixoDto {
  estabelecimento: string;
  valorMediano: Centavos;
  /** As três competências da repetição, `AAAA-MM`. */
  meses: string[];
  categoriaId: number | null;
  meioPagamentoId: number;
  responsavelId: number;
  diaMes: number;
}

/** #5: fixo cujo último lançamento subiu 5% ou mais sobre o anterior. */
export interface AumentoDeFixoDto {
  recorrenciaId: number;
  descricao: string;
  valorAnterior: Centavos;
  valorAtual: Centavos;
  percentual: number;
}

export interface SugestoesDeFixoDto {
  sugestoes: SugestaoDeFixoDto[];
  aumentos: AumentoDeFixoDto[];
}
