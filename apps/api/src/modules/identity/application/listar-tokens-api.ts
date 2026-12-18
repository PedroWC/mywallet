import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import type { TokenApi } from '../domain/token-api';
import { CasoDeUsoIdentity } from './deps';

/** CA-02: só os tokens do usuário do contexto. */
export class ListarTokensApi<Cx> extends CasoDeUsoIdentity<Record<string, never>, TokenApi[], Cx> {
  protected override autorizar(_entrada: Record<string, never>, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    _entrada: Record<string, never>,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<TokenApi[]>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    return ok(await this.deps.repos(cx).tokensApi.listarDoUsuario(ctx.usuarioId));
  }
}
