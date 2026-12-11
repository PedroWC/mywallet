import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, type Result } from '../../../shared-kernel';
import { faturaNaoFechada } from '../domain';
import type { DepsStatement } from './deps';
import { type ConferenciaVisao, montarConferencia } from './montar-conferencia';

/**
 * UC-12 A1, HU-22 #4 (RN-FAT-16): volta a fatura a EM_CONFERENCIA e libera os lançamentos. A nota de
 * fechamento gravada permanece (o repositório só a escreve ao fechar).
 */
export class ReabrirFatura<Cx> extends CasoDeUsoFinanceiro<{ faturaId: number }, ConferenciaVisao, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsStatement<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { faturaId }: { faturaId: number },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<ConferenciaVisao>> {
    const faturas = this.deps.faturas(cx, usuarioId);
    const fatura = await faturas.buscarParaAtualizar(faturaId);
    if (!fatura) return falha(naoEncontrado());
    if (fatura.status !== 'FECHADA') return falha(faturaNaoFechada());
    await faturas.definirStatus(fatura.id, { status: 'EM_CONFERENCIA', nota: null });
    return montarConferencia(this.deps, cx, usuarioId, fatura.id);
  }
}
