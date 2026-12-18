import type { Context, MiddlewareHandler } from 'hono';
import { ErroDeNegocio } from '../../shared-kernel';
import { responderProblema } from './problema';

export type OpcoesLimiteDeTaxa = {
  janelaMs: number;
  /** Fixo, ou calculado por requisição (ex.: limite do usuário dono do token). */
  maximo: number | ((c: Context) => number);
  chave: (c: Context) => string | null;
  agora?: () => number;
  /** Teto de chaves em memória; ao estourar, a mais antiga é despejada. */
  maxChaves?: number;
};

/** Janela fixa em memória (instância única). */
export function limitarTaxa(opcoes: OpcoesLimiteDeTaxa): MiddlewareHandler {
  const agora = opcoes.agora ?? Date.now;
  const maxChaves = opcoes.maxChaves ?? 10_000;
  // Ordem de inserção = ordem de início da janela (a chave renovada volta para o fim).
  const contadores = new Map<string, { inicio: number; total: number }>();
  return async (c, next) => {
    const chave = opcoes.chave(c);
    if (chave === null) return next();
    const t = agora();
    let entrada = contadores.get(chave);
    if (!entrada || t - entrada.inicio >= opcoes.janelaMs) {
      contadores.delete(chave);
      for (const [k, v] of contadores) {
        if (t - v.inicio < opcoes.janelaMs) break;
        contadores.delete(k);
      }
      while (contadores.size >= maxChaves) {
        const maisAntiga = contadores.keys().next().value;
        if (maisAntiga === undefined) break;
        contadores.delete(maisAntiga);
      }
      entrada = { inicio: t, total: 0 };
      contadores.set(chave, entrada);
    }
    entrada.total += 1;
    const maximo = typeof opcoes.maximo === 'function' ? opcoes.maximo(c) : opcoes.maximo;
    if (entrada.total > maximo) {
      const restanteMs = entrada.inicio + opcoes.janelaMs - t;
      const resposta = responderProblema(
        c,
        new ErroDeNegocio('LIMITE', 'MUITAS_REQUISICOES', 'Muitas requisições. Tente de novo em instantes.'),
      );
      resposta.headers.set('Retry-After', String(Math.max(1, Math.ceil(restanteMs / 1000))));
      return resposta;
    }
    return next();
  };
}
