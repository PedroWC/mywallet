import type { LimitesTokenDto } from '@extrato/shared';
import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { limitesDoToken } from '../domain/limites-token';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { usuarioId: number; porMinuto: number | null; porDia: number | null };

/** RN-USR-13: o admin ajusta o limite do token de API de um usuário; `null` volta ao padrão do papel. */
export class AjustarLimitesToken<Cx> extends CasoDeUsoIdentity<Entrada, LimitesTokenDto, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<LimitesTokenDto>> {
    const repos = this.deps.repos(cx);
    const alvo = await repos.usuarios.buscarPorIdParaAtualizar(entrada.usuarioId);
    if (!alvo) return falha(naoEncontrado());
    const anterior = await repos.usuarios.lerLimitesToken(alvo.id);
    await repos.usuarios.atualizarLimitesToken(
      alvo.id,
      { porMinuto: entrada.porMinuto, porDia: entrada.porDia },
      this.deps.relogio.agora(),
    );
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.USUARIO_LIMITES_TOKEN_ALTERADOS,
      atorId: ctx.usuarioId,
      alvoId: alvo.id,
      entidade: 'usuario',
      entidadeId: alvo.id,
      detalhe: { de: anterior, para: { porMinuto: entrada.porMinuto, porDia: entrada.porDia } },
    });
    const efetivo = limitesDoToken({
      papel: alvo.papel,
      limiteTokenMinuto: entrada.porMinuto,
      limiteTokenDia: entrada.porDia,
    });
    return ok({ efetivo, ajuste: { porMinuto: entrada.porMinuto, porDia: entrada.porDia } });
  }
}
