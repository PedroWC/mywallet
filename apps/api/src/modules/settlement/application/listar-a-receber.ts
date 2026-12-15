import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { type Centavos, ok, type Result } from '../../../shared-kernel';
import type { DepsSettlement } from './deps';
import { calcularSaldos, type SaldoDoResponsavel, totalAReceber } from './saldos';

export type SaidaListarAReceber = { itens: SaldoDoResponsavel[]; totalAReceber: Centavos };

/** RF-ARE-01, HU-23 #1: saldo por responsável não titular. */
export class ListarAReceber<Cx> extends CasoDeUsoFinanceiro<Record<string, never>, SaidaListarAReceber, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsSettlement<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    _entrada: Record<string, never>,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaListarAReceber>> {
    const itens = await calcularSaldos(
      this.deps.cadastros(cx, usuarioId),
      this.deps.porResponsavel(cx, usuarioId),
      this.deps.repos(cx, usuarioId).acertos,
    );
    return ok({ itens, totalAReceber: totalAReceber(itens) });
  }
}
