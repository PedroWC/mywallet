import type { QueryClient } from '@tanstack/react-query';

/**
 * Tudo o que deriva dos lançamentos: lista, resumo do mês (S-04), parcelamentos, conferência e lista
 * de faturas, a receber, reserva (S-17) e relatório anual (S-18). Qualquer mutação que grava lançamento
 * (direto, fixos, parcelas, importação, conferência) chama esta função, para nenhuma tela ficar velha.
 *
 * `manterFatura`: id de uma conferência que a própria mutação acabou de gravar no cache com a resposta
 * (HU-20: sem novo GET); essa entrada não é invalidada.
 */
export function invalidarFinanceiro(qc: QueryClient, opcoes: { manterFatura?: number } = {}) {
  const { manterFatura } = opcoes;
  return Promise.all([
    qc.invalidateQueries({ queryKey: ['lancamentos'] }),
    qc.invalidateQueries({ queryKey: ['resumo-mes'] }),
    qc.invalidateQueries({ queryKey: ['parcelamentos'] }),
    qc.invalidateQueries({
      queryKey: ['fatura'],
      predicate: (q) =>
        manterFatura === undefined || !(q.queryKey.length === 2 && q.queryKey[1] === manterFatura),
    }),
    qc.invalidateQueries({ queryKey: ['faturas'] }),
    qc.invalidateQueries({ queryKey: ['a-receber'] }),
    qc.invalidateQueries({ queryKey: ['reserva'] }),
    qc.invalidateQueries({ queryKey: ['relatorio-anual'] }),
    // #8: quantidade e total de cada etiqueta mudam com qualquer lançamento.
    qc.invalidateQueries({ queryKey: ['etiquetas'] }),
  ]);
}

/** Preferências que mudam cifras (ex.: `incluirTerceirosNoSaldo`) mexem no resumo, anual, a receber e reserva. */
export function invalidarCifrasDePreferencia(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: ['resumo-mes'] }),
    qc.invalidateQueries({ queryKey: ['relatorio-anual'] }),
    qc.invalidateQueries({ queryKey: ['a-receber'] }),
    qc.invalidateQueries({ queryKey: ['reserva'] }),
  ]);
}
