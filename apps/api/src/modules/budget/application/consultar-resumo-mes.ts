import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, dataNoFuso, ok, type Result } from '../../../shared-kernel';
import {
  avaliarOrcamento,
  calcularResumo,
  type OrcamentoAvaliado,
  politicaPara,
  type ResumoMes,
} from '../domain';
import type { DepsBudget } from './deps';

export type EntradaResumoMes = { competencia?: string };
export type SaidaResumoMes = ResumoMes & { orcamento: OrcamentoAvaliado | null };

/**
 * UC-09 / HU-16 e UC-15 / HU-17: resumo da competência (ausente = a de hoje no fuso do usuário) e,
 * só com o modo ligado, a avaliação 50/30/20 (D-03, RN-ORC-01). Leitura por SQL agregado.
 */
export class ConsultarResumoMes<Cx> extends CasoDeUsoFinanceiro<EntradaResumoMes, SaidaResumoMes, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsBudget<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { competencia }: EntradaResumoMes,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaResumoMes>> {
    const consulta = this.deps.consulta(cx, usuarioId);
    await consulta.iniciarRetrato();
    const prefs = await this.deps.cadastros(cx, usuarioId).preferencias();
    const hoje = dataNoFuso(this.deps.relogio.agora(), prefs.fuso);
    let c = Competencia.daData(hoje);
    if (competencia !== undefined) {
      const p = Competencia.parse(competencia);
      if (!p.ok) return p;
      c = p.valor;
    }
    const a = await consulta.agregar(c, { hoje, incluirTerceiros: prefs.incluirTerceirosNoSaldo });
    const aReceber = await this.deps.aReceber(cx, usuarioId).totalAReceber();
    const resumo = calcularResumo(a, { competencia: c, hoje, aReceber });
    const orcamento = avaliarOrcamento(politicaPara(prefs), a.receitas, a.consumoPorGrupo, a.naoClassificado);
    return ok({ ...resumo, orcamento });
  }
}
