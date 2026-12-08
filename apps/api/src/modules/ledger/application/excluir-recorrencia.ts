import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, type Result } from '../../../shared-kernel';
import type { DepsLedger } from './deps';

/** HU-13: fixo que já gerou lançamentos não se exclui (409 `RECORRENCIA_COM_LANCAMENTOS`); encerra-se. */
export class ExcluirRecorrencia<Cx> extends CasoDeUsoFinanceiro<{ id: number }, void, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara({ id }: { id: number }, usuarioId: number, cx: Cx): Promise<Result<void>> {
    const repo = this.deps.repos(cx, usuarioId).recorrencias;
    if (!(await repo.buscarParaAtualizar(id))) return falha(naoEncontrado());
    return repo.excluir(id);
  }
}
