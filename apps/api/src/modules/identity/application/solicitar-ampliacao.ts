import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import { CasoDeUsoIdentity } from './deps';

export type EntradaSolicitarAmpliacao = { recurso?: string; mensagem?: string };

/**
 * B4: o usuário pede mais cota. Sem cobrança (T2-O6), o pedido fica na auditoria para o admin atender em
 * Admin → Usuários → Plano e cota. O autor e o alvo são sempre o usuário do contexto (RN-ISO-01).
 */
export class SolicitarAmpliacao<Cx> extends CasoDeUsoIdentity<EntradaSolicitarAmpliacao, void, Cx> {
  protected override autorizar(_entrada: EntradaSolicitarAmpliacao, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    entrada: EntradaSolicitarAmpliacao,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<void>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.AMPLIACAO_SOLICITADA,
      atorId: ctx.usuarioId,
      alvoId: ctx.usuarioId,
      entidade: 'assinatura',
      detalhe: { recurso: entrada.recurso ?? null, mensagem: entrada.mensagem ?? null },
    });
    return ok(undefined);
  }
}
