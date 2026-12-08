import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import type { RecorrenciaVisao } from '../domain/recorrencia';
import type { DepsLedger } from './deps';

/** HU-13: ativos, pausados e encerrados. */
export class ListarRecorrencias<Cx> extends CasoDeUsoFinanceiro<
  Record<string, never>,
  RecorrenciaVisao[],
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    _entrada: Record<string, never>,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<RecorrenciaVisao[]>> {
    return ok(await this.deps.repos(cx, usuarioId).recorrencias.listar());
  }
}
