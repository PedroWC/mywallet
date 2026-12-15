import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import { montarRelatorioAnual, type RelatorioAnual } from '../domain';
import type { DepsBudget } from './deps';

/** UC/HU-26: relatório do ano, mês a mês, com a mesma semântica do resumo do mês. Somente leitura. */
export class ConsultarRelatorioAnual<Cx> extends CasoDeUsoFinanceiro<{ ano: number }, RelatorioAnual, Cx> {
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
  ): Promise<Result<RelatorioAnual>> {
    const anual = this.deps.anual(cx, usuarioId);
    await anual.iniciarRetrato();
    const prefs = await this.deps.cadastros(cx, usuarioId).preferencias();
    const linhas = await anual.agregarAno(ano, { incluirTerceiros: prefs.incluirTerceirosNoSaldo });
    const registros = await this.deps.reserva(cx, usuarioId).registrosDeMeta();
    return ok(montarRelatorioAnual(ano, linhas, registros));
  }
}
