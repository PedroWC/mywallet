import type { Centavos } from '../dinheiro';
import type { SentidoAcerto } from './esquemas';

export type SituacaoSaldo = 'DEVE_A_VOCE' | 'VOCE_DEVE' | 'QUITADO';

export interface SaldoResponsavelDto {
  responsavel: { id: number; nome: string; ativo: boolean };
  saldo: Centavos;
  situacao: SituacaoSaldo;
}

export interface AReceberDto {
  itens: SaldoResponsavelDto[];
  /** Soma dos saldos positivos. */
  totalAReceber: Centavos;
}

export type MovimentoAReceberDto =
  | {
      origem: 'LANCAMENTO';
      id: number;
      data: string;
      descricao: string;
      tipo: 'DESPESA' | 'ESTORNO';
      valor: Centavos;
      parcela: { numero: number; total: number } | null;
    }
  | {
      origem: 'ACERTO';
      id: number;
      data: string;
      descricao: string | null;
      sentido: SentidoAcerto;
      valor: Centavos;
    };

export interface ExtratoResponsavelDto {
  responsavel: { id: number; nome: string; ativo: boolean };
  saldo: Centavos;
  situacao: SituacaoSaldo;
  /** Data decrescente, depois id decrescente. */
  movimentos: MovimentoAReceberDto[];
  truncado: boolean;
}

export interface AcertoDto {
  id: number;
  responsavelId: number;
  data: string;
  valor: Centavos;
  sentido: SentidoAcerto;
  observacao: string | null;
}
