import type { Centavos } from '../dinheiro';

export type StatusFatura = 'EM_CONFERENCIA' | 'FECHADA';
export type StatusItemFatura =
  | 'PENDENTE'
  | 'CONFERIDO'
  | 'PROVAVEL'
  | 'DIVERGENTE'
  | 'SO_NA_FATURA'
  | 'DUPLICADO'
  | 'IGNORADO';
export type CategoriaItemFatura = 'COMPRA' | 'ESTORNO' | 'PAGAMENTO' | 'ENCARGO' | 'ANUIDADE' | 'OUTRO';

export const STATUS_PENDENTES: readonly StatusItemFatura[] = [
  'PENDENTE',
  'PROVAVEL',
  'DIVERGENTE',
  'SO_NA_FATURA',
  'DUPLICADO',
];

export interface FaturaResumoDto {
  id: number;
  meioPagamento: { id: number; nome: string };
  competencia: string;
  status: StatusFatura;
  totalFatura: Centavos;
  totalLancado: Centavos;
  diferenca: Centavos;
  pendencias: number;
  importadaEm: string;
  fechadaEm: string | null;
}

export interface LancamentoNaFaturaDto {
  id: number;
  data: string;
  estabelecimento: string;
  valor: Centavos;
  tipo: 'DESPESA' | 'ESTORNO';
  responsavel: { id: number; nome: string };
  parcela: { numero: number; total: number } | null;
  conferido: boolean;
}

export interface ItemFaturaDto {
  id: number;
  ordem: number;
  data: string;
  descricao: string;
  valor: Centavos;
  parcela: { numero: number; total: number } | null;
  categoria: CategoriaItemFatura;
  status: StatusItemFatura;
  decisaoUsuario: boolean;
  nota: string | null;
  lancamento: LancamentoNaFaturaDto | null;
  /** |item| menos o lançamento; só existe com lançamento. */
  diferencaValor: Centavos | null;
  diferencaDias: number | null;
}

export interface ConferenciaDto {
  fatura: FaturaResumoDto & {
    dataFechamento: string | null;
    dataVencimento: string | null;
    diferencaExtracao: Centavos;
    notaFechamento: string | null;
  };
  contagem: Record<StatusItemFatura, number>;
  itens: ItemFaturaDto[];
  naoApareceram: LancamentoNaFaturaDto[];
}

export type CandidatoItemDto = LancamentoNaFaturaDto & { diferencaDias: number };

export interface ListaFaturasDto {
  itens: FaturaResumoDto[];
}
