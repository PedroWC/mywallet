import { type Centavos, type Competencia, falha, ok, type Result } from '../../../shared-kernel';
import { encerramentoInvalido } from './erros';
import type { TipoLancamento } from './lancamento';

export type TipoRecorrencia = Extract<TipoLancamento, 'DESPESA' | 'RECEITA' | 'APORTE_RESERVA'>;

export interface Recorrencia {
  id: number;
  descricao: string;
  estabelecimento: string;
  tipo: TipoRecorrencia;
  valorPadrao: Centavos;
  valorVariavel: boolean;
  diaMes: number;
  /** Nulo só no fixo de `APORTE_RESERVA` (RN-RES-07). */
  meioPagamentoId: number | null;
  responsavelId: number;
  categoriaId: number | null;
  ativa: boolean;
  inicioCompetencia: Competencia;
  fimCompetencia: Competencia | null;
}

export type DadosRecorrencia = Omit<Recorrencia, 'id' | 'ativa' | 'fimCompetencia'>;

export type RecorrenciaVisao = Recorrencia & {
  meioNome: string | null;
  responsavelNome: string;
  categoriaNome: string | null;
  categoriaGrupo: string | null;
};

export type SituacaoRecorrencia = 'ATIVA' | 'PAUSADA' | 'ENCERRADA';

export function situacao(r: Pick<Recorrencia, 'ativa' | 'fimCompetencia'>): SituacaoRecorrencia {
  if (r.fimCompetencia !== null) return 'ENCERRADA';
  return r.ativa ? 'ATIVA' : 'PAUSADA';
}

/** RN-REC-01. */
export function cobre(r: Recorrencia, c: Competencia): boolean {
  return (
    r.ativa &&
    r.inicioCompetencia.compare(c) <= 0 &&
    (r.fimCompetencia === null || r.fimCompetencia.compare(c) >= 0)
  );
}

export function validarEncerramento(
  r: Pick<Recorrencia, 'inicioCompetencia'>,
  fim: Competencia,
): Result<Competencia> {
  if (fim.compare(r.inicioCompetencia) < 0) return falha(encerramentoInvalido());
  return ok(fim);
}
