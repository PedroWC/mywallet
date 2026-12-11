import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { type Centavos, ok, type Result } from '../../../shared-kernel';
import { type FaturaListada, totalLancado } from '../domain';
import type { DepsStatement } from './deps';
import { candidatosDaFatura } from './montar-conferencia';

export type FaturaResumo = FaturaListada & { totalLancado: Centavos; diferenca: Centavos };

/** S-13: faturas do usuário, competência mais recente primeiro, com o total lançado de cada uma. */
export class ListarFaturas<Cx> extends CasoDeUsoFinanceiro<undefined, FaturaResumo[], Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsStatement<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(_e: undefined, usuarioId: number, cx: Cx): Promise<Result<FaturaResumo[]>> {
    const faturas = await this.deps.faturas(cx, usuarioId).listar();
    const resumo: FaturaResumo[] = [];
    for (const f of faturas) {
      const lancado = totalLancado(await candidatosDaFatura(this.deps, cx, usuarioId, f));
      resumo.push({ ...f, totalLancado: lancado, diferenca: f.totalFatura - lancado });
    }
    return ok(resumo);
  }
}
