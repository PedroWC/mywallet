import { exigirAdmin } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { ok, type Result } from '../../../shared-kernel';
import { CasoDeUsoIdentity } from './deps';
import { type ConviteResumo, resumoDoConvite } from './emissao-convite';

export class ListarConvites<Cx> extends CasoDeUsoIdentity<undefined, ConviteResumo[], Cx> {
  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirAdmin(ctx);
  }

  protected override async executar(
    _entrada: undefined,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<ConviteResumo[]>> {
    const agora = this.deps.relogio.agora();
    const convites = await this.deps.repos(cx).convites.listar();
    return ok(convites.map((c) => resumoDoConvite(c, agora)));
  }
}
