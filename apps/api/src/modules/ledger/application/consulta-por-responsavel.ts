import type { Centavos, DataCivil } from '../../../shared-kernel';

/**
 * Porta do `ledger` para o `settlement` (RN-ARE-02): consumo por responsável, em todas as
 * competências, incluindo despesas pagas com a reserva. O `settlement` não lê `lancamento`.
 */
export interface ConsultaPorResponsavel {
  totais(): Promise<{ responsavelId: number; despesas: Centavos; estornos: Centavos }[]>;
  /** DESPESA e ESTORNO do responsável, data e id decrescentes. */
  movimentos(
    responsavelId: number,
    limite: number,
  ): Promise<
    {
      id: number;
      data: DataCivil;
      estabelecimento: string;
      tipo: 'DESPESA' | 'ESTORNO';
      valor: Centavos;
      parcela: { numero: number; total: number } | null;
    }[]
  >;
}
