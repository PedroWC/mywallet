import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { DepsLedger } from './deps';

/** RN-ETQ-04: remove a etiqueta e só os vínculos; os lançamentos continuam. */
export class ExcluirEtiqueta<Cx> extends CasoDeUsoFinanceiro<{ id: number }, void, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara({ id }: { id: number }, usuarioId: number, cx: Cx): Promise<Result<void>> {
    const removida = await this.deps.repos(cx, usuarioId).etiquetas.excluir(id);
    return removida ? ok(undefined) : falha(naoEncontrado());
  }
}
