import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { Categoria } from '../domain/categoria';
import type { DepsRegistry } from './deps';

export class AlterarAtivoCategoria<Cx> extends CasoDeUsoFinanceiro<
  { id: number; ativo: boolean },
  Categoria,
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
  ): Promise<Result<Categoria>> {
    const repos = this.deps.repos(cx, usuarioId);
    const atual = await repos.categorias.buscar(entrada.id);
    if (!atual) return falha(naoEncontrado());
    await repos.categorias.definirAtivo(entrada.id, entrada.ativo);
    return ok({ ...atual, ativo: entrada.ativo });
  }
}
