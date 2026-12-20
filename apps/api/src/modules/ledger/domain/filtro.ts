import type { Competencia } from '../../../shared-kernel';
import type { OrigemLancamento, TipoLancamento } from './lancamento';

export interface FiltroLancamentos {
  competencia?: Competencia;
  /** Dia exato da compra (AAAA-MM-DD). */
  data?: string;
  meioId?: number;
  responsavelId?: number;
  categoriaId?: number;
  semCategoria?: boolean;
  tipo?: TipoLancamento;
  /** Já normalizado. */
  texto?: string;
  conferido?: boolean;
  origem?: OrigemLancamento;
  /** #8: só os lançamentos com esta etiqueta. */
  etiquetaId?: number;
}
