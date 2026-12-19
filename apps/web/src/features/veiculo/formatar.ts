/** Formatação das unidades inteiras das estatísticas do veículo; só a exibição vira decimal. */

const inteiro = new Intl.NumberFormat('pt-BR');

function decimal(valor: number, divisor: number, casas: number): string {
  const sinal = valor < 0 ? '−' : '';
  const abs = Math.abs(valor);
  const parteInteira = Math.floor(abs / divisor);
  const resto = String(abs % divisor).padStart(casas, '0');
  return `${sinal}${inteiro.format(parteInteira)},${resto}`;
}

/** km/l × 100 → `12,50`. */
export const formatarConsumo = (centesimos: number) => decimal(centesimos, 100, 2);
/** mililitros → `40,388` (litros). */
export const formatarLitros = (ml: number) => decimal(ml, 1000, 3);
/** milésimos de real → `R$ 6,190`. */
export const formatarMilesimos = (milesimos: number) => `R$ ${decimal(milesimos, 1000, 3)}`;
export const formatarKm = (km: number) => inteiro.format(km);

/** Preço do litro em milésimos de real, sem o símbolo da moeda: `5899` → `5,899`. */
export const formatarPrecoCampo = (milesimos: number) => decimal(milesimos, 1000, 3);

/** `"5,899"` → 5899; aceita até 3 casas e rejeita o resto (sem ponto flutuante). */
export function lerTresCasas(texto: string): number | null {
  const t = texto.trim().replace(/^R\$\s*/, '');
  const m = /^(\d{1,7})(?:,(\d{1,3}))?$/.exec(t);
  if (!m) return null;
  const inteira = m[1] ?? '0';
  const frac = (m[2] ?? '').padEnd(3, '0');
  return Number(inteira) * 1000 + Number(frac);
}

/** Primeiro dia do mês `meses - 1` antes do mês de `hoje`: o período inclui o mês corrente. */
export function inicioDoPeriodo(hoje: string, meses: number): string {
  const indice = Number(hoje.slice(0, 4)) * 12 + (Number(hoje.slice(5, 7)) - 1) - (meses - 1);
  return `${Math.floor(indice / 12)}-${String((indice % 12) + 1).padStart(2, '0')}-01`;
}

/** Preço do litro (milésimos) de um abastecimento, a partir do valor pago (centavos) e dos litros (ml). */
export const precoDoAbastecimento = (valorCentavos: number, litrosMl: number) =>
  Math.round((valorCentavos * 10000) / litrosMl);
