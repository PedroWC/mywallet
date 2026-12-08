import { normalizarEstabelecimento } from '../../../shared-kernel';
import type { LinhaBruta } from './planilha';

export type Coluna = 'data' | 'estabelecimento' | 'valor' | 'proprietario' | 'categoria' | 'pg' | 'obs';

const SINONIMOS: Record<Coluna, string[]> = {
  data: ['data'],
  estabelecimento: ['estabelecimento', 'descricao', 'local'],
  valor: ['valor'],
  proprietario: ['proprietario', 'dono'],
  categoria: ['categoria'],
  pg: ['ispg', 'pg', 'pago'],
  obs: ['obs', 'observacao'],
};
const OBRIGATORIAS: Coluna[] = ['data', 'estabelecimento', 'valor', 'proprietario'];
const LINHAS_PROCURADAS = 10;

const normalizarRotulo = (s: string) => normalizarEstabelecimento(s).replace(/\s+/g, '');

export function localizarCabecalho(
  linhas: LinhaBruta[],
): { numero: number; indices: Partial<Record<Coluna, number>> } | null {
  for (const linha of linhas.slice(0, LINHAS_PROCURADAS)) {
    const indices: Partial<Record<Coluna, number>> = {};
    linha.valores.forEach((v, i) => {
      if (typeof v !== 'string') return;
      const rotulo = normalizarRotulo(v);
      for (const [coluna, nomes] of Object.entries(SINONIMOS) as [Coluna, string[]][]) {
        if (indices[coluna] === undefined && nomes.includes(rotulo)) indices[coluna] = i;
      }
    });
    if (OBRIGATORIAS.every((c) => indices[c] !== undefined)) return { numero: linha.numero, indices };
  }
  return null;
}
