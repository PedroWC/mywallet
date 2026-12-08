import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import type { Centavos, Competencia } from '../../../shared-kernel';
import { ok, type Result } from '../../../shared-kernel';
import { competenciaAtual } from './consultar-parcelamento';
import type { DepsLedger } from './deps';

export type ParcelasPorCompetencia = { competencia: Competencia; quantidade: number; total: Centavos }[];

/** RF-PAR-04: parcelas por competência, a partir da atual (inclusive). */
export class ParcelasAVencer<Cx> extends CasoDeUsoFinanceiro<
  Record<string, never>,
  ParcelasPorCompetencia,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    _: Record<string, never>,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<ParcelasPorCompetencia>> {
    const atual = await competenciaAtual(this.deps, cx, usuarioId);
    return ok(await this.deps.repos(cx, usuarioId).parcelamentos.aVencer(atual));
  }
}
