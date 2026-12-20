import { exigirAdmin } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { ok, type Result } from '../../../shared-kernel';
import type { Plano } from '../domain/plano';
import { CasoDeUsoIdentity } from './deps';

/** Catálogo de planos, só para o admin; não traz dado de nenhum usuário. */
export class ListarPlanos<Cx> extends CasoDeUsoIdentity<undefined, Plano[], Cx> {
  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirAdmin(ctx);
  }

  protected override async executar(
    _entrada: undefined,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Plano[]>> {
    return ok(await this.deps.repos(cx).planos.listar());
  }
}
