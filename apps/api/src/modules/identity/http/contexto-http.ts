import type { Context } from 'hono';
import type { ContextoExecucao } from '../../../application/contexto';
import type { VariaveisApp } from '../../../infra/http/app';
import { ipDoCliente } from '../../../infra/http/ip';
import { responderProblema } from '../../../infra/http/problema';
import type { Result } from '../../../shared-kernel';
import type { Desfecho } from '../application/sessao';

export type ContextoHttp = Context<{ Variables: VariaveisApp }>;

/** Contexto autenticado (se `autenticar` rodou) ou anônimo com request id e IP. */
export function contextoDaRequisicao(c: ContextoHttp): ContextoExecucao {
  const autenticado = c.get('contexto');
  if (autenticado) return autenticado;
  const ip = ipDoCliente(c) ?? undefined;
  return { usuarioId: null, papel: null, requestId: c.get('requestId'), ...(ip === undefined ? {} : { ip }) };
}

export function responderResultado<T>(
  c: ContextoHttp,
  r: Result<T>,
  sucesso: (valor: T) => Response,
): Response {
  return r.ok ? sucesso(r.valor) : responderProblema(c, r.erro);
}

/** Recusa com efeito já comitado (login falho, reuso de refresh) vira problem+json. */
export function responderDesfecho<T>(
  c: ContextoHttp,
  d: Desfecho<T>,
  sucesso: (valor: T) => Response,
): Response {
  return d.tipo === 'SUCESSO' ? sucesso(d.valor) : responderProblema(c, d.erro);
}

export const userAgentDe = (c: ContextoHttp): string | null => c.req.header('User-Agent') ?? null;
