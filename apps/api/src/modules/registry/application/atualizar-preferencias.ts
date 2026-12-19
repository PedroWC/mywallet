import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import { type EntradaPreferencias, type Preferencias, validarPreferencias } from '../domain/parametros';
import type { DepsRegistry } from './deps';

export class AtualizarPreferencias<Cx> extends CasoDeUsoFinanceiro<
  { preferencias: EntradaPreferencias },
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
    entrada: { preferencias: EntradaPreferencias },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<Preferencias>> {
    const repos = this.deps.repos(cx, usuarioId);
    const atual = await repos.parametros.obter();
    // Percentuais ausentes mantêm o gravado.
    const v = validarPreferencias({
      ...entrada.preferencias,
      convencaoCompetencia: entrada.preferencias.convencaoCompetencia ?? atual.convencaoCompetencia,
      pctNecessidades: entrada.preferencias.pctNecessidades ?? atual.pctNecessidades,
      pctDesejos: entrada.preferencias.pctDesejos ?? atual.pctDesejos,
      pctPoupanca: entrada.preferencias.pctPoupanca ?? atual.pctPoupanca,
    });
    if (!v.ok) return v;
    await repos.parametros.salvar(v.valor);
    return ok(await repos.parametros.obter());
  }
}
