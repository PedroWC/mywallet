import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { statusDoConvite } from '../domain/convite';
import { conviteNaoPendente } from '../domain/erros';
import { CasoDeUsoIdentity } from './deps';
import { type ConviteResumo, resumoDoConvite } from './emissao-convite';

type Entrada = { conviteId: number };

/** HU-03 #5. */
export class RevogarConvite<Cx> extends CasoDeUsoIdentity<Entrada, ConviteResumo, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<ConviteResumo>> {
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    const convite = await repos.convites.buscarPorId(entrada.conviteId);
    if (!convite) return falha(naoEncontrado());
    if (statusDoConvite(convite, agora) !== 'PENDENTE') return falha(conviteNaoPendente());

    // Condicional: revogações ou aceites simultâneos não passam duas vezes.
    if (!(await repos.convites.revogar(convite.id, agora))) return falha(conviteNaoPendente());
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.CONVITE_REVOGADO,
      atorId: ctx.usuarioId,
      entidade: 'convite',
      entidadeId: convite.id,
      detalhe: { email: convite.email },
    });
    return ok(resumoDoConvite({ ...convite, revogadoEm: agora }, agora));
  }
}
