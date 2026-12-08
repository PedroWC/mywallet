import { normalizarEstabelecimento } from '../../../shared-kernel';

export interface PalavrasChave {
  receita: readonly string[];
  estorno: readonly string[];
}

const contem = (texto: string, palavras: readonly string[]) =>
  palavras.some((p) => {
    const n = normalizarEstabelecimento(p);
    return n !== '' && texto.includes(` ${n} `);
  });

/**
 * Negativo → RECEITA ou ESTORNO por palavra-chave inteira em estabelecimento + observação
 * (RN-IMP-03). Receita vence; nenhuma palavra → ESTORNO ambíguo.
 */
export function classificarNegativo(
  estabelecimento: string,
  obs: string | null,
  p: PalavrasChave,
): { tipo: 'RECEITA' | 'ESTORNO'; ambiguo: boolean } {
  const texto = ` ${normalizarEstabelecimento(`${estabelecimento} ${obs ?? ''}`)} `;
  if (contem(texto, p.receita)) return { tipo: 'RECEITA', ambiguo: false };
  if (contem(texto, p.estorno)) return { tipo: 'ESTORNO', ambiguo: false };
  return { tipo: 'ESTORNO', ambiguo: true };
}
