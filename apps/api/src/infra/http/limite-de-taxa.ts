import type { Context, MiddlewareHandler } from 'hono';
import { ErroDeNegocio } from '../../shared-kernel';
import { responderProblema } from './problema';

export type OpcoesLimiteDeTaxa = {
  janelaMs: number;
  maximo: number;
  chave: (c: Context) => string | null;
  agora?: () => number;
};

/** Janela fixa em memória (instância única). */
export function limitarTaxa(opcoes: OpcoesLimiteDeTaxa): MiddlewareHandler {
  const agora = opcoes.agora ?? Date.now;
  const contadores = new Map<string, { inicio: number; total: number }>();
  return async (c, next) => {
    const chave = opcoes.chave(c);
    if (chave === null) return next();
    const t = agora();
    let entrada = contadores.get(chave);
    if (!entrada || t - entrada.inicio >= opcoes.janelaMs) {
      entrada = { inicio: t, total: 0 };
      contadores.set(chave, entrada);
      for (const [k, v] of contadores) if (t - v.inicio >= opcoes.janelaMs) contadores.delete(k);
    }
    entrada.total += 1;
    if (entrada.total > opcoes.maximo) {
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
