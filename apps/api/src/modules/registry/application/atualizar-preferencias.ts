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
    // RN-FUN-02: sem a funcionalidade, a escolha gravada não muda e a resposta mostra o modo desligado.
    const incluido = (await this.deps.guarda.garantirFuncionalidade(cx, usuarioId, 'modo503020')).ok;
    // Campos opcionais ausentes mantêm o gravado (app antigo em cache não os conhece).
    const v = validarPreferencias({
      ...entrada.preferencias,
      modoOrcamento: incluido ? entrada.preferencias.modoOrcamento : atual.modoOrcamento,
      convencaoCompetencia: entrada.preferencias.convencaoCompetencia ?? atual.convencaoCompetencia,
      tetoPorCategoria: entrada.preferencias.tetoPorCategoria ?? atual.tetoPorCategoria,
      pctNecessidades: entrada.preferencias.pctNecessidades ?? atual.pctNecessidades,
      pctDesejos: entrada.preferencias.pctDesejos ?? atual.pctDesejos,
      pctPoupanca: entrada.preferencias.pctPoupanca ?? atual.pctPoupanca,
      lembrarFaturas: entrada.preferencias.lembrarFaturas ?? atual.lembrarFaturas,
      lembrarFixos: entrada.preferencias.lembrarFixos ?? atual.lembrarFixos,
    });
    if (!v.ok) return v;
    await repos.parametros.salvar(v.valor);
    const salvas = await repos.parametros.obter();
    return ok({ ...salvas, modoOrcamento: salvas.modoOrcamento && incluido });
  }
}
