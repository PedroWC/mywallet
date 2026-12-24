import type { Centavos, Funcionalidades, Limites } from '../shared-kernel';

export type PlanoDoCatalogo = {
  readonly id: number;
  readonly codigo: string;
  readonly nome: string;
  readonly ativo: boolean;
  readonly padrao: boolean;
  readonly limites: Limites;
  readonly funcionalidades: Funcionalidades;
  /** `null` = não é vendido. */
  readonly precoMensal: Centavos | null;
};

/** Leitura do catálogo de planos, que é do `identity`, para os módulos que dependem dele. */
export interface CatalogoDePlanos {
  listar(): Promise<PlanoDoCatalogo[]>;
}
