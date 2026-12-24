import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import type { TipoDeTermo } from '../domain/cadastro';
import { aceiteObrigatorio, sessaoInvalida } from '../domain/erros';
import { CasoDeUsoIdentity } from './deps';
import { versoesVigentes } from './estado-do-cadastro';

type Entrada = Partial<Record<TipoDeTermo, string>>;

/** A5 (RN-TER-01, RN-TER-02): só a versão vigente vale; grava tipo, versão e data. Idempotente. */
export class AceitarTermos<Cx> extends CasoDeUsoIdentity<Entrada, void, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<void>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const versoes = versoesVigentes(this.deps);
    if (!versoes || entrada.TERMOS !== versoes.TERMOS || entrada.PRIVACIDADE !== versoes.PRIVACIDADE) {
      return falha(aceiteObrigatorio());
    }
    const novos = await this.deps
      .repos(cx)
      .aceites.registrar(ctx.usuarioId, versoes, this.deps.relogio.agora());
    if (novos > 0) {
      await this.auditar(cx, ctx, {
        acao: ACOES_AUDITORIA.TERMOS_ACEITOS,
        atorId: ctx.usuarioId,
        alvoId: ctx.usuarioId,
        detalhe: { termos: versoes.TERMOS, privacidade: versoes.PRIVACIDADE },
      });
    }
    return ok(undefined);
  }
}
