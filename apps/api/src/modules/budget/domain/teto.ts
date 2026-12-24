import type { Centavos, Competencia } from '../../../shared-kernel';

/** Definição vigente de uma categoria numa competência; `valor` nulo = sem teto (RN-TET-03). */
export type TetoVigente = { categoriaId: number; valor: Centavos | null; desde: Competencia };

export interface RepositorioTetos {
  /** Uma definição por categoria e competência: definir de novo no mesmo mês substitui. */
  definir(categoriaId: number, c: Competencia, valor: Centavos | null): Promise<void>;
  /** Definição vigente de cada categoria em `c`: a de maior competência até ela. */
  vigentesEm(c: Competencia): Promise<TetoVigente[]>;
}
