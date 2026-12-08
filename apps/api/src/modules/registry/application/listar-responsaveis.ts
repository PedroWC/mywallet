import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import type { Responsavel } from '../domain/responsavel';
import type { DepsRegistry } from './deps';

export class ListarResponsaveis<Cx> extends CasoDeUsoFinanceiro<
  { incluirInativos: boolean },
  Responsavel[],
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: { incluirInativos: boolean },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Responsavel[]>> {
    const repos = this.deps.repos(cx, usuarioId);
    return ok(await repos.responsaveis.listar({ incluirInativos: entrada.incluirInativos }));
  }
}
