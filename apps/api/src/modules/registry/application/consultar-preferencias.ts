import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import type { Preferencias } from '../domain/parametros';
import type { DepsRegistry } from './deps';

export class ConsultarPreferencias<Cx> extends CasoDeUsoFinanceiro<Record<string, never>, Preferencias, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    _entrada: Record<string, never>,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Preferencias>> {
    const repos = this.deps.repos(cx, usuarioId);
    return ok(await repos.parametros.obter());
  }
}
