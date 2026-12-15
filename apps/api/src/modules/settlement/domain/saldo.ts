import type { Centavos, DataCivil } from '../../../shared-kernel';
import type { SentidoAcerto } from './acerto';

export type SituacaoSaldo = 'DEVE_A_VOCE' | 'VOCE_DEVE' | 'QUITADO';

/** RN-ARE-02: despesas − estornos − acertos RECEBIDO + acertos PAGO. */
export function saldoAReceber(t: {
  despesas: Centavos;
  estornos: Centavos;
  recebidos: Centavos;
  pagos: Centavos;
}): Centavos {
  return t.despesas - t.estornos - t.recebidos + t.pagos;
}

/** RN-ARE-03: positivo = o responsável deve ao usuário; negativo = o usuário deve a ele. */
export function situacaoDoSaldo(saldo: Centavos): SituacaoSaldo {
  return saldo > 0 ? 'DEVE_A_VOCE' : saldo < 0 ? 'VOCE_DEVE' : 'QUITADO';
}

export type MovimentoLancamento = {
  origem: 'LANCAMENTO';
  id: number;
  data: DataCivil;
  descricao: string;
  tipo: 'DESPESA' | 'ESTORNO';
  valor: Centavos;
  parcela: { numero: number; total: number } | null;
};

export type MovimentoAcerto = {
  origem: 'ACERTO';
  id: number;
  data: DataCivil;
  descricao: string | null;
  sentido: SentidoAcerto;
  valor: Centavos;
};

export type Movimento = MovimentoLancamento | MovimentoAcerto;

/** Extrato: data decrescente, depois id decrescente (acerto antes de lançamento no empate total). */
export function mesclarExtrato(
  lancamentos: MovimentoLancamento[],
  acertos: MovimentoAcerto[],
  limite: number,
): { movimentos: Movimento[]; truncado: boolean } {
  const todos: Movimento[] = [...lancamentos, ...acertos].sort(
    (a, b) =>
      (a.data < b.data ? 1 : a.data > b.data ? -1 : 0) ||
      b.id - a.id ||
      (a.origem === b.origem ? 0 : a.origem === 'ACERTO' ? -1 : 1),
  );
  return { movimentos: todos.slice(0, limite), truncado: todos.length > limite };
}
