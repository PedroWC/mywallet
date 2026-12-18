import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { Veiculo } from '../domain/veiculo';
import type { DepsRegistry } from './deps';

export class AlterarAtivoVeiculo<Cx> extends CasoDeUsoFinanceiro<
  { id: number; ativo: boolean },
  Veiculo,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: { id: number; ativo: boolean },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Veiculo>> {
    const repos = this.deps.repos(cx, usuarioId);
    const atual = await repos.veiculos.buscar(entrada.id);
    if (!atual) return falha(naoEncontrado());
    await repos.veiculos.definirAtivo(entrada.id, entrada.ativo);
    return ok({ ...atual, ativo: entrada.ativo });
  }
}
