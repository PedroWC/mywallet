import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { DepsSettlement } from './deps';

/** HU-23 #3 (saldo recalculado): exclui o acerto; alheio ou inexistente: 404. */
export class ExcluirAcerto<Cx> extends CasoDeUsoFinanceiro<{ id: number }, void, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsSettlement<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara({ id }: { id: number }, usuarioId: number, cx: Cx): Promise<Result<void>> {
    const acertos = this.deps.repos(cx, usuarioId).acertos;
    if (!(await acertos.buscar(id))) return falha(naoEncontrado());
    await acertos.excluir(id);
    return ok(undefined);
  }
}
