import type { Centavos, Competencia, DataCivil } from '../../../shared-kernel';

export type GrupoOrcamento = 'NECESSIDADES' | 'DESEJOS' | 'POUPANCA_DIVIDAS';
export const GRUPOS_ORCAMENTO: readonly GrupoOrcamento[] = ['NECESSIDADES', 'DESEJOS', 'POUPANCA_DIVIDAS'];

export type TipoMeio = 'CREDITO' | 'DEBITO' | 'PIX' | 'DINHEIRO' | 'OUTRO';

export type GastoDoDia = { dia: number; total: Centavos };
export type TotalPorMeio = { id: number; nome: string; tipo: TipoMeio; total: Centavos };
export type TotalPorResponsavel = { id: number; nome: string; titular: boolean; total: Centavos };
export type TotalPorCategoria = { id: number | null; nome: string | null; total: Centavos };

/** Somas da competência lidas por SQL agregado (semântica em `infra/consulta-resumo-postgres.ts`). */
export interface AgregadosDoMes {
  receitas: Centavos;
  despesasFixas: Centavos;
  despesasVariaveis: Centavos;
  estornos: Centavos;
  variaveisAteHoje: Centavos;
  estornosAteHoje: Centavos;
  aportes: Centavos;
  /** Gasto líquido por dia civil da competência (RN-MES-08); só dias com lançamento elegível, em ordem crescente. */
  gastoDiario: GastoDoDia[];
  porMeio: TotalPorMeio[];
  porResponsavel: TotalPorResponsavel[];
  porCategoria: TotalPorCategoria[];
  consumoPorGrupo: Record<GrupoOrcamento, Centavos>;
  naoClassificado: Centavos;
  fixosPendentes: number;
  pendentesClassificacao: number;
}

/** Porta de leitura do `budget`, construída com `(cx, usuarioId)` (RN-ISO-01). */
export interface ConsultaResumoMes {
  /** Abre o retrato único da transação (somente leitura): as consultas seguintes veem o mesmo instante. */
  iniciarRetrato(): Promise<void>;
  agregar(c: Competencia, o: { hoje: DataCivil; incluirTerceiros: boolean }): Promise<AgregadosDoMes>;
  /** RN-TET-04: DESPESA − ESTORNO por categoria, com as exclusões do 50/30/20; só categorias com lançamento. */
  consumoPorCategoria(c: Competencia, incluirTerceiros: boolean): Promise<Map<number, Centavos>>;
}
