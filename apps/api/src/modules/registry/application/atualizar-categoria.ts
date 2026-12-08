import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { Categoria, DadosCategoria } from '../domain/categoria';
import { validarCategoria } from '../domain/categoria';
import type { DepsRegistry } from './deps';

export class AtualizarCategoria<Cx> extends CasoDeUsoFinanceiro<
  { id: number; dados: DadosCategoria },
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
    entrada: { id: number; dados: DadosCategoria },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Categoria>> {
    const repos = this.deps.repos(cx, usuarioId);
    const v = validarCategoria(entrada.dados);
    if (!v.ok) return v;
    if (!(await repos.categorias.buscar(entrada.id))) return falha(naoEncontrado());
    const r = await repos.categorias.atualizar(entrada.id, v.valor);
    if (!r.ok) return r;
    const item = await repos.categorias.buscar(entrada.id);
    return item ? ok(item) : falha(naoEncontrado());
  }
}
