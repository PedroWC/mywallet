/** Valor monetário em centavos (inteiro seguro). Nunca usar float para dinheiro. */
export type Centavos = number;

export function centavos(n: number): Centavos {
  if (!Number.isSafeInteger(n)) {
    // Sem o valor na mensagem: a exceção pode ir ao log (RNF-09).
    throw new RangeError('Centavos deve ser inteiro seguro.');
  }
  return n;
}

export function somar(...v: Centavos[]): Centavos {
  return centavos(v.reduce((acc, x) => acc + x, 0));
}

const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/**
 * Converte um decimal (number ou string) em centavos, via representação textual,
 * sem aritmética de ponto flutuante. Arredonda meio-para-cima no valor absoluto
 * (meio longe do zero): 1.005 -> 101 e -1.005 -> -101.
 */
export function deDecimalOracle(v: number | string): Centavos {
  const texto = typeof v === 'number' ? String(v) : v.trim();
  const m = DECIMAL.exec(texto);
  const inteira = m?.[2] ?? '';
  const fracao = m?.[3] ?? '';
  if (!m || inteira + fracao === '') {
    // Sem o valor na mensagem: a exceção pode ir ao log (RNF-09).
    throw new RangeError('Valor decimal inválido.');
  }
  const negativo = m[1] === '-';
  const expoente = Number(m[4] ?? '0');
  const digitos = inteira + fracao;
  // posição da vírgula dos centavos dentro de `digitos`
  const pos = inteira.length + expoente + 2;
  let parteInteira: string;
  let resto: string;
  if (pos <= 0) {
    parteInteira = '0';
    // pos < 0 => primeiro dígito está abaixo de 0,005; só pos === 0 pode arredondar
    resto = pos === 0 ? digitos : '0';
  } else if (pos >= digitos.length) {
    parteInteira = digitos + '0'.repeat(pos - digitos.length);
    resto = '0';
  } else {
    parteInteira = digitos.slice(0, pos);
    resto = digitos.slice(pos);
  }
  let valor = BigInt(parteInteira);
  if (resto.charAt(0) >= '5') valor += 1n;
  const n = Number(negativo ? -valor : valor);
  return centavos(n === 0 ? 0 : n);
}

export function paraDecimalOracle(c: Centavos): string {
  centavos(c);
  const abs = Math.abs(c);
  const reais = Math.trunc(abs / 100);
  const cent = String(abs % 100).padStart(2, '0');
  return `${c < 0 ? '-' : ''}${reais}.${cent}`;
}

export { parseValorBRL, VALOR_MAXIMO_CENTAVOS } from '@extrato/shared';
