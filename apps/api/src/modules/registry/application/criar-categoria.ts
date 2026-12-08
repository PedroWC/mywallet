import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { Categoria, DadosCategoria } from '../domain/categoria';
import { validarCategoria } from '../domain/categoria';
import type { DepsRegistry } from './deps';

export class CriarCategoria<Cx> extends CasoDeUsoFinanceiro<{ dados: DadosCategoria }, Categoria, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: { dados: DadosCategoria },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Categoria>> {
    const repos = this.deps.repos(cx, usuarioId);
    const v = validarCategoria(entrada.dados);
    if (!v.ok) return v;
    const criado = await repos.categorias.criar(v.valor);
    if (!criado.ok) return criado;
    const item = await repos.categorias.buscar(criado.valor);
    return item ? ok(item) : falha(naoEncontrado());
  }
}
