import { parseValorBRL, VALOR_MAXIMO_CENTAVOS } from '../../../shared-kernel';
import type { ValorCelula } from './planilha';

export type ValorDaCelula = { centavos: number } | 'IGNORAR' | 'INVALIDO';

const comSinal = (negativo: boolean, c: number | null): ValorDaCelula => {
  if (c === null) return 'INVALIDO';
  if (c === 0) return 'IGNORAR';
  return { centavos: negativo ? -c : c };
};

/**
 * Célula de valor → centavos com sinal (RN-IMP-04). Número passa por `toFixed(2)` e é
 * convertido como texto, sem multiplicar float. Vazio, "R$ -", "-" e zero → 'IGNORAR'.
 */
export function centavosDaCelula(v: ValorCelula): ValorDaCelula {
  if (v === null) return 'IGNORAR';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return 'INVALIDO';
    if (Math.abs(v) > VALOR_MAXIMO_CENTAVOS / 100) return 'INVALIDO';
    const texto = v.toFixed(2);
    const negativo = texto.startsWith('-');
    return comSinal(negativo, parseValorBRL(texto.replace('-', '').replace('.', ',')));
  }
  if (typeof v !== 'string') return 'INVALIDO';
  let t = v.replace(/\s+/g, ' ').trim();
  let negativo = false;
  if (t.startsWith('-')) {
    negativo = true;
    t = t.slice(1).trim();
  }
  t = t.replace(/^R\$\s*/, '');
  if (t.startsWith('-')) {
    if (negativo) return 'INVALIDO';
    negativo = true;
    t = t.slice(1).trim();
  }
  if (t === '') return 'IGNORAR';
  return comSinal(negativo, parseValorBRL(t));
}
