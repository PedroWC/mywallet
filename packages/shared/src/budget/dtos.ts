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

export interface ResumoMesDto {
  competencia: string;
  periodo: 'PASSADO' | 'ATUAL' | 'FUTURO';
  receitas: Centavos;
  despesas: Centavos;
  fixos: Centavos;
  variaveis: Centavos;
  aportes: Centavos;
  saldo: Centavos;
  gastoPorDia: Centavos | null;
  projecao: Centavos | null;
  porMeio: { id: number; nome: string; tipo: TipoMeio; total: Centavos }[];
  porResponsavel: { id: number; nome: string; titular: boolean; total: Centavos }[];
  porCategoria: { id: number | null; nome: string | null; total: Centavos }[];
  aReceberTerceiros: Centavos;
  fixosPendentes: number;
  pendentesClassificacao: number;
  orcamento: OrcamentoDto | null;
}
