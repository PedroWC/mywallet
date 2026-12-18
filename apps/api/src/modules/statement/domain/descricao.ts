import { normalizarEstabelecimento } from '../../../shared-kernel';

/** Default do contexto de casamento; as regras leem `ctx.similaridadeMinima` (RN-FAT-07). */
export const SIMILARIDADE_MINIMA_PADRAO = 0.7;

const SUFIXO_PARCELA = /(?:^|\s)(?:parc(?:ela)?\.?\s*)?(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\s*$/i;

function lerSufixo(descricao: string): { numero: number; total: number; indice: number } | null {
  const m = SUFIXO_PARCELA.exec(descricao.trim());
  if (!m) return null;
  const numero = Number(m[1]);
  const total = Number(m[2]);
  if (numero < 1 || numero > total || total > 99) return null;
  return { numero, total, indice: m.index };
}

export function extrairParcela(descricao: string): { numero: number; total: number } | null {
  const s = lerSufixo(descricao);
  return s ? { numero: s.numero, total: s.total } : null;
}

export function normalizarDescricaoItem(descricao: string): string {
  const t = descricao.trim();
  const s = lerSufixo(t);
  return normalizarEstabelecimento(s ? t.slice(0, s.indice) : t);
}

/** Rótulo gravado quando a descrição só tem símbolos: a coluna `descricao_normalizada` não aceita vazio (M-02). */
export const DESCRICAO_NORMALIZADA_PADRAO = 'sem descricao';

/**
 * Normalizada para a coluna do banco. Fica separada de `normalizarDescricaoItem` porque aquela é a
 * medida de texto (`similaridade` a usa e trata o vazio como "sem texto para comparar").
 */
export function normalizarDescricaoParaGravar(descricao: string): string {
  return normalizarDescricaoItem(descricao) || DESCRICAO_NORMALIZADA_PADRAO;
}

function bigramas(s: string): Map<string, number> {
  const mapa = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const b = s.slice(i, i + 2);
    mapa.set(b, (mapa.get(b) ?? 0) + 1);
  }
  return mapa;
}

/** Sørensen-Dice sobre bigramas (multiconjunto) das descrições normalizadas, sem espaços. */
export function similaridade(a: string, b: string): number {
  const x = normalizarDescricaoItem(a).replaceAll(' ', '');
  const y = normalizarDescricaoItem(b).replaceAll(' ', '');
  // Só símbolos não é evidência de que é o mesmo estabelecimento (M-02).
  if (x === '' || y === '') return 0;
  if (x.length < 2 || y.length < 2) return x === y ? 1 : 0;
  const bx = bigramas(x);
  const by = bigramas(y);
  let comum = 0;
  for (const [k, n] of bx) comum += Math.min(n, by.get(k) ?? 0);
  return (2 * comum) / (x.length - 1 + (y.length - 1));
}
