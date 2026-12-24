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
    const p = await repos.parametros.obter();
    // RN-FUN-02: sem a funcionalidade o modo aparece desligado; a escolha gravada fica para quando ela voltar.
    const incluido = (await this.deps.guarda.garantirFuncionalidade(cx, usuarioId, 'modo503020')).ok;
    return ok({ ...p, modoOrcamento: p.modoOrcamento && incluido });
  }
}
