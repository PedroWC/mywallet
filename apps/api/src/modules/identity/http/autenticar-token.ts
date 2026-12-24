import type { MiddlewareHandler } from 'hono';
import type { VariaveisApp } from '../../../infra/http/app';
import { ipDoCliente } from '../../../infra/http/ip';
import { responderProblema } from '../../../infra/http/problema';
import type { Relogio } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import { type AcessoParaLimites, limitesDoToken } from '../domain/limites-token';
import type { GeradorDeTokens } from '../domain/portas';
import {
  type EscopoTokenApi,
  ehTokenApi,
  escopoInsuficiente,
  statusDoTokenApi,
  type TokenApi,
  temEscopo,
  tokenForaDoPlano,
} from '../domain/token-api';
import type { Papel, StatusUsuario } from '../domain/usuario';

type Ambiente = { Variables: VariaveisApp };

export type DepsAutenticarToken = {
  tokens: Pick<GeradorDeTokens, 'hash'>;
  relogio: Relogio;
  buscarToken: (hash: string) => Promise<TokenApi | null>;
  consultarAcesso: (
    usuarioId: number,
  ) => Promise<({ status: StatusUsuario; papel: Papel } & Partial<Omit<AcessoParaLimites, 'papel'>>) | null>;
  /** RN-FUN-01: o plano do dono inclui o acesso por token? Falha da consulta é erro, nunca liberação. */
  tokenApiLiberado: (usuarioId: number) => Promise<boolean>;
  registrarUso: (tokenId: number, agora: Date) => Promise<void>;
};

/**
 * Autentica pelo token de API (`Authorization: Bearer ext_...`) e exige o escopo da rota.
 *
 * Só as rotas de `/agente` o usam: o `autenticar` (JWT) recusa `ext_`, então um token de API nunca abre
 * rota nenhuma que não o declare (CA-07). Token inválido, expirado, revogado ou de usuário inativo
 * responde sempre o mesmo 401 (CA-08); o motivo vai só ao log, sem o token. O escopo e o plano são conferidos por
 * último, para quem não tem credencial válida não descobrir nada sobre as permissões.
 */
export function autenticarToken(
  deps: DepsAutenticarToken,
  escopo: EscopoTokenApi,
): MiddlewareHandler<Ambiente> {
  return async (c, next) => {
    const recusar = (motivo: string) => {
      c.get('logger')?.warn({ motivo }, 'token de API recusado');
      return responderProblema(c, sessaoInvalida());
    };

    const cabecalho = c.req.header('Authorization');
    const bruto = cabecalho?.startsWith('Bearer ') ? cabecalho.slice(7).trim() : '';
    if (!ehTokenApi(bruto)) return recusar('formato');

    const token = await deps.buscarToken(deps.tokens.hash(bruto));
    if (!token) return recusar('desconhecido');
    const agora = deps.relogio.agora();
    const status = statusDoTokenApi(token, agora);
    if (status !== 'ATIVO') return recusar(status.toLowerCase());

    const acesso = await deps.consultarAcesso(token.usuarioId);
    if (acesso?.status !== 'ATIVO') return recusar('usuario_inativo');

    if (!temEscopo(token, escopo)) return responderProblema(c, escopoInsuficiente());
    if (!(await deps.tokenApiLiberado(token.usuarioId))) return responderProblema(c, tokenForaDoPlano());

    await deps.registrarUso(token.id, agora).catch((erro: unknown) => {
      // Falha ao anotar o último uso não pode derrubar o lançamento do usuário.
      c.get('logger')?.warn({ err: erro }, 'token de API: falha ao registrar o último uso');
    });
    const ip = ipDoCliente(c) ?? undefined;
    const logger = c.get('logger');
    if (logger) c.set('logger', logger.child({ usuario_id: token.usuarioId }));
    c.set('contexto', {
      usuarioId: token.usuarioId,
      papel: acesso.papel,
      requestId: c.get('requestId'),
      ...(ip === undefined ? {} : { ip }),
    });
    c.set('tokenApiId', token.id);
    c.set(
      'limitesToken',
      limitesDoToken({
        papel: acesso.papel,
        limiteTokenMinuto: acesso.limiteTokenMinuto ?? null,
        limiteTokenDia: acesso.limiteTokenDia ?? null,
      }),
    );
    await next();
  };
}
