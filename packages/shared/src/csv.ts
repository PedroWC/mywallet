/** Célula de CSV: texto, centavos (number) ou vazio (null). */
export type CelulaCsv = string | number | null;

export const BOM_UTF8 = '﻿';

const GATILHOS_FORMULA = new Set(['=', '+', '-', '@', '\t', '\r']);

/** Centavos inteiros (RNF-19); fração, NaN ou fora do inteiro seguro lança, sem o valor na mensagem (RNF-09). */
function centavosParaTexto(valor: number): string {
  if (!Number.isSafeInteger(valor)) throw new RangeError('Centavos deve ser inteiro seguro.');
  const sinal = valor < 0 ? '-' : '';
  const abs = Math.abs(valor);
  const reais = Math.trunc(abs / 100);
  return `${sinal}${reais},${String(abs % 100).padStart(2, '0')}`;
}

function celula(c: CelulaCsv): string {
  if (c === null) return '';
  if (typeof c === 'number') return centavosParaTexto(c);
  // Proteção contra injeção de fórmula em planilhas (OWASP CSV injection).
  const texto = c.length > 0 && GATILHOS_FORMULA.has(c[0] as string) ? `'${c}` : c;
  return /[;"\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

/** CSV pt-BR: separador `;`, fim de linha CRLF (inclusive na última linha). */
export function paraCsv(linhas: readonly (readonly CelulaCsv[])[]): string {
  return linhas.map((l) => `${l.map(celula).join(';')}\r\n`).join('');
}
