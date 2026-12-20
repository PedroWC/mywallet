import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import { type MesProjetado, projetarMeses } from '../domain/projecao';
import { competenciaAtual } from './consultar-parcelamento';
import type { DepsLedger } from './deps';

/** #2: quanto já está comprometido por parcelas e fixos nos próximos meses. Somente leitura. */
export class ProjetarProximosMeses<Cx> extends CasoDeUsoFinanceiro<{ meses: number }, MesProjetado[], Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { meses }: { meses: number },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<MesProjetado[]>> {
    const atual = await competenciaAtual(this.deps, cx, usuarioId);
    const repos = this.deps.repos(cx, usuarioId);
    const [parcelas, recorrencias, ultimosValores] = [
      await repos.parcelamentos.aVencer(atual),
      await repos.recorrencias.listar(),
      await repos.recorrencias.valoresAnteriores(atual.proxima()),
    ];
    return ok(projetarMeses({ atual, meses, parcelas, recorrencias, ultimosValores }));
  }
}
