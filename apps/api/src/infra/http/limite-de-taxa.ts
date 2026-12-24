import type { Context, MiddlewareHandler } from 'hono';
import type { ContadorDeTaxa } from '../../application/contador-de-taxa';
import { ErroDeNegocio } from '../../shared-kernel';
import { responderProblema } from './problema';

export type OpcoesLimiteDeTaxa = {
  janelaMs: number;
  /** Fixo, ou calculado por requisição (ex.: limite do usuário dono do token). */
  maximo: number | ((c: Context) => number);
  chave: (c: Context) => string | null;
  /** Onde a contagem vive; em produção, o PostgreSQL (E2, ADR-19). */
  contador: ContadorDeTaxa;
  /**
   * O que fazer se o contador falhar (banco fora do ar): `ABRIR` deixa passar com aviso no log; `FECHAR`
   * recusa (500), para login e cadastro, onde passar sem limite seria pior que indisponibilidade.
   */
  naFalha?: 'ABRIR' | 'FECHAR';
  /** Prazo da contagem: o pool espera até 60 s por conexão, tempo demais para decidir. Padrão: 2 s. */
  prazoMs?: number;
  agora?: () => number;
};

const PRAZO_DO_CONTADOR_MS = 2_000;

async function comPrazo<T>(promessa: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<never>((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(new Error('contador de taxa: prazo esgotado')), ms);
  });
  try {
    return await Promise.race([promessa, prazo]);
  } finally {
    clearTimeout(timer);
  }
}

export function limiteExcedido(c: Context, restanteMs: number): Response {
  const resposta = responderProblema(
    c,
    new ErroDeNegocio('LIMITE', 'MUITAS_REQUISICOES', 'Muitas requisições. Tente de novo em instantes.'),
  );
  resposta.headers.set('Retry-After', String(Math.max(1, Math.ceil(restanteMs / 1000))));
  return resposta;
}

/** Janela fixa por chave. */
export function limitarTaxa(opcoes: OpcoesLimiteDeTaxa): MiddlewareHandler {
  const agora = opcoes.agora ?? Date.now;
  return async (c, next) => {
    const chave = opcoes.chave(c);
    if (chave === null) return next();
    let janela: { total: number; restanteMs: number };
    try {
      janela = await comPrazo(
        opcoes.contador.somar(chave, opcoes.janelaMs, agora()),
        opcoes.prazoMs ?? PRAZO_DO_CONTADOR_MS,
      );
    } catch (erro) {
      if (opcoes.naFalha === 'FECHAR') throw erro;
      c.get('logger')?.warn(
        { limite: chave.split(':')[0], erro: erro instanceof Error ? erro.name : 'desconhecido' },
        'limite de taxa indisponivel; requisicao liberada',
      );
      return next();
    }
    const maximo = typeof opcoes.maximo === 'function' ? opcoes.maximo(c) : opcoes.maximo;
    if (janela.total > maximo) return limiteExcedido(c, janela.restanteMs);
    return next();
  };
}
