import type { Centavos } from '../dinheiro';

export interface ParteDaDivisao {
  responsavelId: number;
  valor: Centavos;
}

/**
 * Divisão em partes iguais (RN-DIV-02, decisão 6 da T2-O3): `total` em centavos inteiros; o resto de
 * centavos vai de 1 em 1, começando pela primeira parte (o responsável principal vem primeiro). A soma das
 * partes é exatamente o total e duas partes quaisquer diferem em no máximo 1 centavo (ADR-03).
 * O cliente usa isto como atalho; o servidor só valida a soma do que recebe.
 */
export function dividirEmPartesIguais(total: Centavos, responsavelIds: readonly number[]): ParteDaDivisao[] {
  const n = responsavelIds.length;
  if (n === 0) return [];
  const base = Math.floor(total / n);
  const resto = total - base * n;
  return responsavelIds.map((responsavelId, i) => ({ responsavelId, valor: base + (i < resto ? 1 : 0) }));
}

/**
 * Reescala as partes para um total novo, mantendo a proporção entre elas (ajuste do valor do lançamento à
 * fatura, RN-DIV-04). Maior resto: a soma é exatamente `novoTotal`; empate no resto cai na primeira parte.
 */
export function redistribuirProporcional(
  partes: readonly ParteDaDivisao[],
  novoTotal: Centavos,
): ParteDaDivisao[] {
  const total = partes.reduce((s, p) => s + p.valor, 0);
  if (partes.length === 0 || total === 0) return partes.map((p) => ({ ...p }));
  const bruto = partes.map((p) => ({
    p,
    base: Math.floor((p.valor * novoTotal) / total),
    resto: (p.valor * novoTotal) % total,
  }));
  let sobra = novoTotal - bruto.reduce((s, b) => s + b.base, 0);
  const ordem = bruto
    .map((_, i) => i)
    .sort((a, b) => (bruto[b]?.resto ?? 0) - (bruto[a]?.resto ?? 0) || a - b);
  const extra = new Set<number>();
  for (const i of ordem) {
    if (sobra <= 0) break;
    extra.add(i);
    sobra--;
  }
  return bruto.map((b, i) => ({ responsavelId: b.p.responsavelId, valor: b.base + (extra.has(i) ? 1 : 0) }));
}
