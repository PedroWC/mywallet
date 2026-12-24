import type { Centavos } from '../dinheiro';
import type { GrupoOrcamento, TipoMeio } from '../registry/dtos';

export type SituacaoOrcamento = 'NEUTRO' | 'ATENCAO' | 'EXCEDIDO';

export interface GrupoOrcamentoAvaliadoDto {
  grupo: GrupoOrcamento;
  percentual: number;
  limite: Centavos;
  consumo: Centavos;
  uso: number | null;
  situacao: SituacaoOrcamento;
}

export interface OrcamentoDto {
  grupos: GrupoOrcamentoAvaliadoDto[];
  naoClassificado: Centavos;
}

/** Gasto líquido de um dia do mês civil da competência (RN-MES-08); o total pode ser ≤ 0 por estorno. */
export interface GastoDoDiaDto {
  dia: number;
  total: Centavos;
}

export interface ResumoMesDto {
  competencia: string;
  periodo: 'PASSADO' | 'ATUAL' | 'FUTURO';
  receitas: Centavos;
  despesas: Centavos;
  fixos: Centavos;
  variaveis: Centavos;
  aportes: Centavos;
  saldo: Centavos;
  /** Dias com lançamento elegível, em ordem crescente de `dia` (RN-MES-08). */
  gastoDiario: GastoDoDiaDto[];
  gastoPorDia: Centavos | null;
  projecao: Centavos | null;
  porMeio: { id: number; nome: string; tipo: TipoMeio; total: Centavos }[];
  porResponsavel: { id: number; nome: string; titular: boolean; total: Centavos }[];
  porCategoria: { id: number | null; nome: string | null; total: Centavos }[];
  aReceber: Centavos;
  fixosPendentes: number;
  pendentesClassificacao: number;
  orcamento: OrcamentoDto | null;
  /** Meta de aporte vigente na competência (realizado = `aportes`); null sem meta (HU-24). */
  metaReserva: Centavos | null;
  /** Tetos do mês, maior uso primeiro (RN-TET). `null` = recurso desligado; `[]` = ligado e sem teto. */
  tetos: TetoDoMesDto[] | null;
}

export interface TetoDoMesDto {
  categoriaId: number;
  nome: string;
  teto: Centavos;
  /** Pode ser negativo (mais estornos que despesas); nesse caso `uso` é 0. */
  consumo: Centavos;
  uso: number | null;
  situacao: SituacaoOrcamento;
}

export type MetaReservaDto = (
  | { tipo: 'VALOR'; valor: Centavos }
  | { tipo: 'PERCENTUAL'; percentual: number }
) & { desde: string };

/** Teto vigente hoje de uma categoria ativa (RN-TET-03); `valor` e `desde` nulos = sem teto. */
export interface TetoCategoriaDto {
  categoriaId: number;
  nome: string;
  valor: Centavos | null;
  /** `AAAA-MM` em que o teto vigente foi definido. */
  desde: string | null;
}

export interface MesReservaDto {
  competencia: string;
  aportes: Centavos;
  retiradas: Centavos;
  saldoAcumulado: Centavos;
  meta: Centavos | null;
}

export interface ReservaDto {
  saldo: Centavos;
  hoje: string;
  metaVigente: MetaReservaDto | null;
  /** 12 meses, crescente, terminando na competência de hoje. */
  evolucao: MesReservaDto[];
}

export interface MesRelatorioDto {
  competencia: string;
  receitas: Centavos;
  despesas: Centavos;
  aportes: Centavos;
  retiradasReserva: Centavos;
  saldo: Centavos;
  metaReserva: Centavos | null;
}

export interface RelatorioAnualDto {
  ano: number;
  /** 12 meses. */
  meses: MesRelatorioDto[];
  totais: Omit<MesRelatorioDto, 'competencia'>;
}

/** #3: consumo por categoria em cada mês do ano (DESPESA − ESTORNO, como no resumo do mês). */
export interface CategoriaAnualDto {
  /** `null` na linha "Sem categoria". */
  id: number | null;
  nome: string;
  /** 12 posições, janeiro a dezembro, em centavos. */
  meses: Centavos[];
  total: Centavos;
  /** Último mês com valor contra o anterior, em %; `null` sem base de comparação. */
  variacaoPercentual: number | null;
}

export interface CategoriasAnuaisDto {
  ano: number;
  categorias: CategoriaAnualDto[];
  semCategoria: CategoriaAnualDto;
  totaisPorMes: Centavos[];
}
