import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import { type CategoriasDoAno, montarCategoriasDoAno } from '../domain';
import type { DepsBudget } from './deps';

/** #3: categorias ao longo do ano, com a mesma semântica do resumo do mês. Somente leitura. */
export class ConsultarCategoriasDoAno<Cx> extends CasoDeUsoFinanceiro<{ ano: number }, CategoriasDoAno, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsBudget<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { ano }: { ano: number },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<CategoriasDoAno>> {
    const anual = this.deps.anual(cx, usuarioId);
    await anual.iniciarRetrato();
    return ok(montarCategoriasDoAno(ano, await anual.categoriasDoAno(ano)));
  }
}
