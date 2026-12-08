import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import type { ParcelamentoVisao } from '../domain/parcelamento';
import { competenciaAtual } from './consultar-parcelamento';
import type { DepsLedger } from './deps';

/** RF-PAR-03: não cancelados primeiro, depois `data_compra` desc. */
export class ListarParcelamentos<Cx> extends CasoDeUsoFinanceiro<
  Record<string, never>,
  ParcelamentoVisao[],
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
  ): Promise<Result<ParcelamentoVisao[]>> {
    const atual = await competenciaAtual(this.deps, cx, usuarioId);
    const todos = await this.deps.repos(cx, usuarioId).parcelamentos.listar(atual);
    const ativo = (p: ParcelamentoVisao) => (p.canceladoEm === null ? 0 : 1);
    return ok(
      todos
        .map((p, i) => ({ p, i }))
        .sort((x, y) => ativo(x.p) - ativo(y.p) || x.i - y.i)
        .map(({ p }) => p),
    );
  }
}
