import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import { type Preferencias, validarPreferencias } from '../domain/parametros';
import type { DepsRegistry } from './deps';

export class AtualizarPreferencias<Cx> extends CasoDeUsoFinanceiro<
  { preferencias: Preferencias },
  Preferencias,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: { preferencias: Preferencias },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Preferencias>> {
    const repos = this.deps.repos(cx, usuarioId);
    const v = validarPreferencias(entrada.preferencias);
    if (!v.ok) return v;
    await repos.parametros.salvar(v.valor);
    return ok(await repos.parametros.obter());
  }
}
