import type { DataCivil } from '../../../shared-kernel';

/** Valor de célula já normalizado pelo leitor (sem tipos de biblioteca). */
export type ValorCelula = string | number | { data: DataCivil } | null;

export interface LinhaBruta {
  /** Número da linha no Excel (1-based). */
  numero: number;
  /** Índice 0 = coluna A. */
  valores: ValorCelula[];
}

export interface AbaBruta {
  nome: string;
  linhas: LinhaBruta[];
}

export interface PlanilhaLida {
  abas: AbaBruta[];
}

export const LIMITE_LINHAS_POR_ABA = 5000;
export const LIMITE_ABAS = 60;

/** Texto da célula aparado; `{ data }` e null viram ''. */
export function textoDaCelula(v: ValorCelula | undefined): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number') return String(v);
  return '';
}
