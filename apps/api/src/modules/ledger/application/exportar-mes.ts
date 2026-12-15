import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, falha, ok, type Result } from '../../../shared-kernel';
import { type DepsLedger, detalharVarios, type LancamentoDetalhado } from './deps';

/** RF-REL-02: todos os lançamentos do usuário na competência, por data e id (base do CSV do mês). */
export class ExportarMes<Cx> extends CasoDeUsoFinanceiro<{ competencia: string }, LancamentoDetalhado[], Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { competencia }: { competencia: string },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<LancamentoDetalhado[]>> {
    const c = Competencia.parse(competencia);
    if (!c.ok) return falha(c.erro);
    const itens = await this.deps.repos(cx, usuarioId).lancamentos.listarDaCompetencia(c.valor);
    return ok(await detalharVarios(this.deps, cx, usuarioId, itens));
  }
}
