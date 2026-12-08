import type { Competencia } from '../../../shared-kernel';
import type { TipoLancamento } from './lancamento';

export interface FiltroLancamentos {
  competencia?: Competencia;
  meioId?: number;
  responsavelId?: number;
  categoriaId?: number;
  semCategoria?: boolean;
  tipo?: TipoLancamento;
  /** Já normalizado. */
  texto?: string;
  conferido?: boolean;
}
