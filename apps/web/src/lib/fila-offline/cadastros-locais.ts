import { ErroApi } from '../api';
import type { ArmazemFila } from './tipos';

/** Chaves das cópias locais usadas pela folha de lançamento offline. */
export const CHAVES_CADASTRO = {
  padroes: 'padroes',
  meios: 'meios',
  responsaveis: 'responsaveis',
  categorias: 'categorias',
} as const;

/**
 * Busca na rede e guarda a última resposta boa; sem rede (`status 0`), devolve a cópia do mesmo usuário.
 * Erros do servidor (4xx, 5xx) nunca usam a cópia: ela só cobre a falta de conexão.
 */
export async function comCopiaLocal<T>(d: {
  armazem: ArmazemFila;
  usuarioId: string;
  chave: string;
  buscar(): Promise<T>;
}): Promise<T> {
  try {
    const valor = await d.buscar();
    try {
      await d.armazem.gravarCadastro(d.usuarioId, d.chave, valor);
    } catch {
      // Sem cota para a cópia: a tela segue com a resposta; só o modo offline fica sem cadastros.
    }
    return valor;
  } catch (e) {
    if (e instanceof ErroApi && e.status === 0) {
      const copia = await d.armazem.lerCadastro(d.usuarioId, d.chave).catch(() => null);
      if (copia !== null) return copia as T;
    }
    throw e;
  }
}

/** Há tudo de que a folha precisa para lançar sem rede neste aparelho, para este usuário? */
export async function temCadastrosLocais(armazem: ArmazemFila, usuarioId: string): Promise<boolean> {
  try {
    const chaves = [CHAVES_CADASTRO.padroes, CHAVES_CADASTRO.meios, CHAVES_CADASTRO.responsaveis];
    const copias = await Promise.all(chaves.map((c) => armazem.lerCadastro(usuarioId, c)));
    return copias.every((c) => c !== null);
  } catch {
    return false;
  }
}
