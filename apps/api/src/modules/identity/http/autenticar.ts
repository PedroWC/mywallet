import type { MiddlewareHandler } from 'hono';
import type { VariaveisApp } from '../../../infra/http/app';
import { ipDoCliente } from '../../../infra/http/ip';
import { responderProblema } from '../../../infra/http/problema';
import { ErroDeNegocio } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import type { EmissorDeAccessToken } from '../domain/portas';
import { ehTokenApi } from '../domain/token-api';
import type { Papel, StatusUsuario } from '../domain/usuario';

type Ambiente = { Variables: VariaveisApp };

export type DepsAutenticar = {
  jwt: EmissorDeAccessToken;
  consultarAcesso: (
    usuarioId: number,
  ) => Promise<{ status: StatusUsuario; papel: Papel; tokensValidosApos?: Date | null } | null>;
};

const naoAutenticado = () =>
  new ErroDeNegocio('NAO_AUTENTICADO', 'NAO_AUTENTICADO', 'Faça login para continuar.');

/**
 * Valida o Bearer e consulta status/papel no banco a cada requisição: bloqueio vale na hora
 * (RN-USR-06) e o papel do banco prevalece sobre o do token.
 */
export function autenticar(deps: DepsAutenticar): MiddlewareHandler<Ambiente> {
  return async (c, next) => {
    const cabecalho = c.req.header('Authorization');
    const token = cabecalho?.startsWith('Bearer ') ? cabecalho.slice(7).trim() : '';
    if (!token) return responderProblema(c, naoAutenticado());
    // Token de API só vale em /agente (autenticarToken). Recusa aqui por regra, e não porque o JWT falharia ao ler.
    if (ehTokenApi(token)) return responderProblema(c, sessaoInvalida());
    const claims = await deps.jwt.verificar(token);
    if (!claims) return responderProblema(c, sessaoInvalida());
    const acesso = await deps.consultarAcesso(claims.usuarioId);
    if (acesso?.status !== 'ATIVO') return responderProblema(c, sessaoInvalida());
    // M-07: logout, troca/redefinição de senha, encerrar sessões e bloqueio cortam os access tokens já emitidos.
    // O `iat` tem resolução de segundos: compara com o corte truncado, para que o token emitido logo depois
    // do corte (renovação no mesmo segundo) valha. Custo aceito: token emitido no próprio segundo do corte também vale.
    if (
      acesso.tokensValidosApos &&
      claims.emitidoEm.getTime() < Math.floor(acesso.tokensValidosApos.getTime() / 1000) * 1000
    ) {
      return responderProblema(c, sessaoInvalida());
    }
    const ip = ipDoCliente(c) ?? undefined;
    // Só o id numérico (nunca e-mail ou nome): permite filtrar o log por usuário (O-01).
    const logger = c.get('logger');
    if (logger) c.set('logger', logger.child({ usuario_id: claims.usuarioId }));
    c.set('contexto', {
      usuarioId: claims.usuarioId,
      papel: acesso.papel,
      requestId: c.get('requestId'),
      ...(ip === undefined ? {} : { ip }),
    });
    await next();
  };
}

export function exigirPapel(papel: Papel): MiddlewareHandler<Ambiente> {
  return async (c, next) => {
    const contexto = c.get('contexto');
    if (!contexto) return responderProblema(c, naoAutenticado());
    if (contexto.papel !== papel) {
      return responderProblema(c, new ErroDeNegocio('PROIBIDO', 'ACESSO_NEGADO', 'Acesso negado.'));
    }
    await next();
  };
}
