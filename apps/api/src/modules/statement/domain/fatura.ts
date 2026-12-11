import type { Centavos, Competencia, DataCivil } from '../../../shared-kernel';

export type StatusFatura = 'EM_CONFERENCIA' | 'FECHADA';
export type StatusItem =
  | 'PENDENTE'
  | 'CONFERIDO'
  | 'PROVAVEL'
  | 'DIVERGENTE'
  | 'SO_NA_FATURA'
  | 'DUPLICADO'
  | 'IGNORADO';
/** RN-FAT-17: estados que impedem o fechamento. Espelha `STATUS_PENDENTES` de `@extrato/shared`. */
export const STATUS_PENDENTES: readonly StatusItem[] = [
  'PENDENTE',
  'PROVAVEL',
  'DIVERGENTE',
  'SO_NA_FATURA',
  'DUPLICADO',
];
export type CategoriaItem = 'COMPRA' | 'ESTORNO' | 'PAGAMENTO' | 'ENCARGO' | 'ANUIDADE' | 'OUTRO';

/** Item lido do PDF. `valor` COM SINAL: crédito (estorno, pagamento) é negativo (RN-FAT-03). */
export interface ItemExtraido {
  readonly data: string;
  readonly descricao: string;
  readonly valor: Centavos;
  readonly parcelaNumero: number | null;
  readonly parcelaTotal: number | null;
  readonly categoriaItem: CategoriaItem;
}

export interface FaturaExtraida {
  readonly emissor: string;
  readonly totalFatura: Centavos;
  readonly dataFechamento: string | null;
  readonly dataVencimento: string | null;
  readonly itens: readonly ItemExtraido[];
}

export interface Fatura {
  id: number;
  meioPagamentoId: number;
  competencia: Competencia;
  dataFechamento: DataCivil | null;
  dataVencimento: DataCivil | null;
  totalFatura: Centavos;
  status: StatusFatura;
  hashArquivo: string;
  diferencaExtracao: Centavos;
  notaFechamento: string | null;
  importadaEm: Date;
  fechadaEm: Date | null;
}

/** Item persistido. `valor` COM SINAL (crédito negativo, RN-FAT-03). */
export interface FaturaItem {
  id: number;
  ordem: number;
  data: DataCivil;
  descricaoOriginal: string;
  descricaoNormalizada: string;
  valor: Centavos;
  parcelaNumero: number | null;
  parcelaTotal: number | null;
  categoria: CategoriaItem;
  lancamentoId: number | null;
  status: StatusItem;
  pontuacao: number | null;
  decisaoUsuario: boolean;
  nota: string | null;
}

/** RN-FAT-03: total da fatura menos a soma dos itens (com sinal). */
export function diferencaDaExtracao(f: FaturaExtraida): Centavos {
  return f.totalFatura - f.itens.reduce((s, i) => s + i.valor, 0);
}
