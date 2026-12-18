import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, type Result } from '../../../shared-kernel';
import type { DepsRegistry } from './deps';

export class ExcluirVeiculo<Cx> extends CasoDeUsoFinanceiro<{ id: number }, void, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(entrada: { id: number }, usuarioId: number, cx: Cx): Promise<Result<void>> {
    const repos = this.deps.repos(cx, usuarioId);
    if (!(await repos.veiculos.buscar(entrada.id))) return falha(naoEncontrado());
    return repos.veiculos.excluir(entrada.id);
  }
}
