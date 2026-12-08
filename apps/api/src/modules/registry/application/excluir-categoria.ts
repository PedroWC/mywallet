import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, type Result } from '../../../shared-kernel';
import type { DepsRegistry } from './deps';

export class ExcluirCategoria<Cx> extends CasoDeUsoFinanceiro<{ id: number }, void, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(entrada: { id: number }, usuarioId: number, cx: Cx): Promise<Result<void>> {
    const repos = this.deps.repos(cx, usuarioId);
    const atual = await repos.categorias.buscar(entrada.id);
    if (!atual) return falha(naoEncontrado());
    return repos.categorias.excluir(entrada.id);
  }
}
