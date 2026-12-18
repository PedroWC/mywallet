import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import type { Veiculo } from '../domain/veiculo';
import type { DepsRegistry } from './deps';

export class ListarVeiculos<Cx> extends CasoDeUsoFinanceiro<{ incluirInativos: boolean }, Veiculo[], Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: { incluirInativos: boolean },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Veiculo[]>> {
    const repos = this.deps.repos(cx, usuarioId);
    return ok(await repos.veiculos.listar({ incluirInativos: entrada.incluirInativos }));
  }
}
