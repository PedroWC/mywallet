import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import { CasoDeUsoIdentity } from './deps';

/** CA-04: alheio, inexistente e já revogado respondem o mesmo 404 (RN-ISO-03). */
export class RevogarTokenApi<Cx> extends CasoDeUsoIdentity<{ id: number }, void, Cx> {
  protected override autorizar(_entrada: { id: number }, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    entrada: { id: number },
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<void>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const revogou = await this.deps
      .repos(cx)
      .tokensApi.revogar(ctx.usuarioId, entrada.id, this.deps.relogio.agora());
    if (!revogou) return falha(naoEncontrado());
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.TOKEN_API_REVOGADO,
      atorId: ctx.usuarioId,
      alvoId: ctx.usuarioId,
      entidade: 'token_api',
      entidadeId: entrada.id,
    });
    return ok(undefined);
  }
}
