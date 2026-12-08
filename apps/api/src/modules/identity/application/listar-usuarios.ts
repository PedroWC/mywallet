import { exigirAdmin } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { ok, type Result } from '../../../shared-kernel';
import { CasoDeUsoIdentity } from './deps';
import { resumoDoUsuario, type UsuarioResumoAdmin } from './resumo-usuario';

/** HU-05 #4 / RN-USR-08. */
export class ListarUsuarios<Cx> extends CasoDeUsoIdentity<undefined, UsuarioResumoAdmin[], Cx> {
  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirAdmin(ctx);
  }

  protected override async executar(
    _entrada: undefined,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<UsuarioResumoAdmin[]>> {
    return ok((await this.deps.repos(cx).usuarios.listar()).map(resumoDoUsuario));
  }
}
