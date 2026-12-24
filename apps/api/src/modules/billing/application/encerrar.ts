import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { desistenciaForaDoPrazo } from '../domain/erros';
import { somarDias } from '../domain/periodo';
import { recalcularConta } from './aplicar-pagamento';
import { CasoDeUsoBilling } from './deps';
import { encerrarAssinaturaNoGateway } from './encerrar-assinatura';

const DIAS_PARA_DESISTIR = 7;

/** Decisão 13: para de renovar e o acesso vai até o fim do que já foi pago, sem carência. Repetir não muda nada. */
export class CancelarRenovacao<Cx> extends CasoDeUsoBilling<undefined, void, Cx> {
  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    _entrada: undefined,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<void>> {
    const usuarioId = ctx.usuarioId as number;
    const agora = this.deps.relogio.agora();
    const conta = await this.deps.vigencia(cx).travar(usuarioId);
    if (!conta) return falha(naoEncontrado());
    const { vigencia: v } = conta;
    const encerrou = await encerrarAssinaturaNoGateway(this.deps.repos(cx), usuarioId, agora);
    const paraDeRenovar = v.origem === 'PAGA' && v.renovacaoCanceladaEm === null;
    if (paraDeRenovar) {
      await recalcularConta(this.deps, cx, usuarioId, { ...v, renovacaoCanceladaEm: agora });
    }
    if (encerrou || paraDeRenovar) {
      await this.auditar(cx, ctx, {
        acao: ACOES_AUDITORIA.RENOVACAO_CANCELADA,
        atorId: usuarioId,
        alvoId: usuarioId,
        entidade: 'assinatura',
      });
    }
    return ok(undefined);
  }
}

/**
 * Direito de arrependimento (decisão 13): até 7 dias do primeiro pagamento, devolve tudo e encerra na hora. Vale
 * aqui no ato; a fila pede o reembolso, uma vez por pagamento, até o gateway aceitar (CA-H03, CA-H04).
 */
export class DesistirDaAssinatura<Cx> extends CasoDeUsoBilling<undefined, void, Cx> {
  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    _entrada: undefined,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<void>> {
    const usuarioId = ctx.usuarioId as number;
    const agora = this.deps.relogio.agora();
    const repos = this.deps.repos(cx);
    const conta = await this.deps.vigencia(cx).travar(usuarioId);
    if (!conta) return falha(naoEncontrado());
    const jaPagas = await repos.cobrancas.jaPagasDoUsuario(usuarioId);
    const pagas = jaPagas.filter((c) => c.status === 'PAGA');
    const primeira = jaPagas[0];
    if (!primeira?.pagoEm || pagas.length === 0) return falha(desistenciaForaDoPrazo('SEM_PAGAMENTO'));
    if (agora > somarDias(primeira.pagoEm, DIAS_PARA_DESISTIR)) return falha(desistenciaForaDoPrazo('PRAZO'));
    const devolver = pagas.filter((c) => c.gatewayPagamentoId !== null);
    if (devolver.length === 0) return falha(desistenciaForaDoPrazo('PAGAMENTO_MANUAL'));

    await encerrarAssinaturaNoGateway(repos, usuarioId, agora);
    for (const c of devolver) {
      await repos.cobrancas.mudar(c.id, { status: 'ESTORNADA' });
      await repos.fila.enfileirar('REEMBOLSAR', c.gatewayPagamentoId as string, agora);
    }
    await recalcularConta(this.deps, cx, usuarioId, conta.vigencia);
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.DESISTENCIA_SOLICITADA,
      atorId: usuarioId,
      alvoId: usuarioId,
      entidade: 'cobranca',
      detalhe: { cobrancas: devolver.map((c) => c.id) },
    });
    return ok(undefined);
  }
}
