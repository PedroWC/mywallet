import { ErroDeNegocio, falha, ok, type Result } from '../shared-kernel';
import type { ContextoExecucao } from './contexto';

export function permitirAnonimo(): Result<void> {
  return ok(undefined);
}

export function exigirAutenticado(ctx: ContextoExecucao): Result<void> {
  if (ctx.usuarioId === null) {
    return falha(new ErroDeNegocio('NAO_AUTENTICADO', 'NAO_AUTENTICADO', 'Faça login para continuar.'));
  }
  return ok(undefined);
}

export function exigirAdmin(ctx: ContextoExecucao): Result<void> {
  const autenticado = exigirAutenticado(ctx);
  if (!autenticado.ok) return autenticado;
  if (ctx.papel !== 'ADMIN') {
    return falha(new ErroDeNegocio('PROIBIDO', 'ACESSO_NEGADO', 'Acesso negado.'));
  }
  return ok(undefined);
}
