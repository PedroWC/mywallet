import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { type Centavos, ok, type Result } from '../../../shared-kernel';
import type { FaturaListada } from '../domain';
import type { DepsStatement } from './deps';

export type FaturaResumo = FaturaListada & { totalLancado: Centavos; diferenca: Centavos };

/**
 * S-13: faturas do usuário, competência mais recente primeiro, com o total lançado de cada uma. São três
 * consultas, qualquer que seja o número de faturas; o total é o mesmo da conferência (`candidatosDaFatura`).
 */
export class ListarFaturas<Cx> extends CasoDeUsoFinanceiro<undefined, FaturaResumo[], Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsStatement<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(_e: undefined, usuarioId: number, cx: Cx): Promise<Result<FaturaResumo[]>> {
    const repositorio = this.deps.faturas(cx, usuarioId);
    const faturas = await repositorio.listar();
    if (faturas.length === 0) return ok([]);
    const totais = await this.deps.lancamentos(cx, usuarioId).totaisDasFaturas(
      faturas.map((f) => ({ id: f.id, meioId: f.meioPagamentoId, competencia: f.competencia.toString() })),
      await repositorio.vinculos(),
    );
    return ok(
      faturas.map((f) => {
        const totalLancado = totais.get(f.id) ?? 0;
        return { ...f, totalLancado, diferenca: f.totalFatura - totalLancado };
      }),
    );
  }
}
