/** Valor monetário em centavos (inteiro seguro). Nunca usar float para dinheiro. */
export type Centavos = number;

/** Teto de NUMBER(14,2): 999.999.999.999,99 */
export const VALOR_MAXIMO_CENTAVOS = 99_999_999_999_999;

const BRL = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

/** Aceita "1.234,56", "R$ 12,5", "7". Rejeita vazio, letras, mais de 2 decimais e valores acima do teto. */
export function parseValorBRL(texto: string): Centavos | null {
  const limpo = texto.replace(/^\s*R\$\s*/, '').trim();
  const m = BRL.exec(limpo);
  if (!m?.[1]) return null;
  const reais = m[1].replaceAll('.', '');
  const cent = (m[2] ?? '').padEnd(2, '0');
  const n = Number(reais) * 100 + Number(cent);
  return Number.isSafeInteger(n) && n <= VALOR_MAXIMO_CENTAVOS ? n : null;
}

/** Centavos → `R$ 1.234,56` (espaço comum, não NBSP); negativos como `-R$ 0,05`. */
export function formatarBRL(c: Centavos): string {
  const negativo = c < 0;
  const abs = Math.abs(Math.round(c));
  const inteiro = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const frac = (abs % 100).toString().padStart(2, '0');
  return `${negativo ? '-' : ''}R$ ${inteiro},${frac}`;
}

export type TeclaValor = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | ',' | '⌫';

const MAX_INTEIROS = 12;
const MAX_DECIMAIS = 2;

/** Teclado numérico de valor: aplica uma tecla ao buffer textual (ex.: `'45,9'`). */
export function aplicarTeclaValor(buffer: string, tecla: TeclaValor): string {
  if (tecla === '⌫') return buffer.slice(0, -1);
  if (tecla === ',') {
    if (buffer.includes(',')) return buffer;
    return buffer === '' ? '0,' : `${buffer},`;
  }
  const [inteiros = '', decimais] = buffer.split(',');
  if (decimais !== undefined) {
    return decimais.length >= MAX_DECIMAIS ? buffer : buffer + tecla;
  }
  if (inteiros === '0') return tecla;
  return inteiros.length >= MAX_INTEIROS ? buffer : buffer + tecla;
}

/** Buffer → centavos; `null` se vazio ou inválido. */
export function valorDoBuffer(buffer: string): Centavos | null {
  if (buffer === '') return null;
  return parseValorBRL(buffer.endsWith(',') ? buffer.slice(0, -1) : buffer);
}

/** Exibe o buffer como o usuário digita, preservando decimais parciais: `'1234,5'` → `'R$ 1.234,5'`. */
export function exibirBuffer(buffer: string): string {
  const [inteiros = '', decimais] = buffer.split(',');
  const milhar = (inteiros === '' ? '0' : inteiros).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${milhar}${decimais === undefined ? '' : `,${decimais}`}`.replace(/^R\$ 0$/, 'R$ 0,00');
}

export function bufferDeCentavos(c: Centavos): string {
  const abs = Math.abs(Math.round(c));
  return `${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}
