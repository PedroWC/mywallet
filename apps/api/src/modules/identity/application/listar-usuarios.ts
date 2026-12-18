import { exigirAdmin } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { ok, type Result } from '../../../shared-kernel';
import { limitesDoToken } from '../domain/limites-token';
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
    const repo = this.deps.repos(cx).usuarios;
    const [usuarios, ajustes] = await Promise.all([repo.listar(), repo.listarAjustesDeLimitesToken()]);
    return ok(
      usuarios.map((u) => {
        const ajuste = ajustes.get(u.id) ?? { porMinuto: null, porDia: null };
        const efetivo = limitesDoToken({
          papel: u.papel,
          limiteTokenMinuto: ajuste.porMinuto,
          limiteTokenDia: ajuste.porDia,
        });
        return { ...resumoDoUsuario(u), limitesToken: { efetivo, ajuste } };
      }),
    );
  }
}
