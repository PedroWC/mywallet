import type { VigenciaDaConta } from '../../../application/vigencia-da-assinatura';
import { calcularPeriodos, type PagamentoNaSequencia, type Periodo, somarDias } from './periodo';

export type EntradaDaVigencia = {
  atual: VigenciaDaConta;
  /** Só as cobranças `PAGA` da conta, em qualquer ordem. */
  pagamentos: readonly PagamentoNaSequencia[];
  planoPadraoId: number;
  agora: Date;
};

/**
 * RN-COB-03: refaz a vigência a partir de todas as cobranças pagas. Serve para o pagamento novo e para o estorno,
 * que só tira a cobrança da lista. O prazo é o maior entre o que é grátis e o que foi pago mais a carência.
 */
export function recalcularVigencia(e: EntradaDaVigencia): { vigencia: VigenciaDaConta; periodos: Periodo[] } {
  const { atual } = e;
  const periodos = calcularPeriodos(e.pagamentos);
  const ultimo = periodos.at(-1);
  if (!ultimo) return { vigencia: semPagamento(e), periodos };

  const pagoAte = ultimo.fim;
  const carencia = e.pagamentos.find((p) => p.id === ultimo.cobrancaId)?.carenciaDias ?? 0;
  const fimPago = atual.renovacaoCanceladaEm ? pagoAte : somarDias(pagoAte, carencia);
  // Pago já vencido e conta em outra situação (o admin mudou depois): só o histórico é corrigido.
  if (atual.origem !== 'PAGA' && fimPago <= e.agora) return { vigencia: { ...atual, pagoAte }, periodos };

  const gratisAte = atual.planoId === ultimo.planoId ? atual.gratisAte : null;
  return {
    vigencia: {
      ...atual,
      planoId: ultimo.planoId,
      origem: 'PAGA',
      gratisAte,
      pagoAte,
      fimEm: gratisAte && gratisAte > fimPago ? gratisAte : fimPago,
      planoAposFimId: e.planoPadraoId,
    },
    periodos,
  };
}

function semPagamento({ atual, planoPadraoId }: EntradaDaVigencia): VigenciaDaConta {
  if (atual.origem !== 'PAGA') return { ...atual, pagoAte: null };
  const semPago = { ...atual, pagoAte: null, renovacaoCanceladaEm: null };
  if (atual.gratisAte) {
    return { ...semPago, origem: atual.testeUsadoEm ? 'TESTE' : 'CORTESIA', fimEm: atual.gratisAte };
  }
  return { ...semPago, origem: 'PADRAO', planoId: planoPadraoId, fimEm: null, planoAposFimId: null };
}
