import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { type DepsLedger, detalhar, type LancamentoDetalhado } from './deps';

export class ConsultarLancamento<Cx> extends CasoDeUsoFinanceiro<{ id: number }, LancamentoDetalhado, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { id }: { id: number },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<LancamentoDetalhado>> {
    const l = await this.deps.repos(cx, usuarioId).lancamentos.buscar(id);
    return l ? ok(await detalhar(this.deps, cx, usuarioId, l)) : falha(naoEncontrado());
  }
}
