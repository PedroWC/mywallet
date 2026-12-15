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

/**
 * Ordem cronológica de um mesmo dia: os lançamentos vêm antes dos acertos (o acerto do dia quita o
 * que foi gasto até ele). Ids de origens diferentes não se comparam.
 */
const ORDEM_NO_DIA: Record<Movimento['origem'], number> = { LANCAMENTO: 0, ACERTO: 1 };

/**
 * Compara dois movimentos na ordem cronológica (data, origem no dia, id dentro da origem). O resumo
 * copiável usa a mesma chave para cortar "depois do último acerto".
 */
export function compararMovimentos(
  a: Pick<Movimento, 'data' | 'origem' | 'id'>,
  b: Pick<Movimento, 'data' | 'origem' | 'id'>,
): number {
  return (
    (a.data < b.data ? -1 : a.data > b.data ? 1 : 0) ||
    ORDEM_NO_DIA[a.origem] - ORDEM_NO_DIA[b.origem] ||
    a.id - b.id
  );
}

/** Extrato: o mais recente primeiro (inverso de `compararMovimentos`; no mesmo dia, acerto acima). */
export function mesclarExtrato(
  lancamentos: MovimentoLancamento[],
  acertos: MovimentoAcerto[],
  limite: number,
): { movimentos: Movimento[]; truncado: boolean } {
  const todos: Movimento[] = [...lancamentos, ...acertos].sort((a, b) => compararMovimentos(b, a));
  return { movimentos: todos.slice(0, limite), truncado: todos.length > limite };
}
