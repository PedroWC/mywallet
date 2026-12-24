import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { ok, type Result } from '../../../shared-kernel';
import type { Metricas } from '../domain/metricas';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { meses: number };

/** T2-O8 (D3): como o serviço vai, só com agregados (RN-MET). */
export class ConsultarMetricas<Cx> extends CasoDeUsoIdentity<Entrada, Metricas, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'METRICAS_VER');
  }

  protected override async executar(
    { meses }: Entrada,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Metricas>> {
    const repos = this.deps.repos(cx);
    await repos.transacao.tornarSomenteLeitura();
    return ok(await repos.metricas.consultar({ agora: this.deps.relogio.agora(), meses }));
  }
}
