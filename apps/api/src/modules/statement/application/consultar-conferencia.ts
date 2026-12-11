import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import type { Result } from '../../../shared-kernel';
import type { DepsStatement } from './deps';
import { type ConferenciaVisao, montarConferencia } from './montar-conferencia';

/** S-14: a conferência de uma fatura do usuário (alheia ou inexistente → 404 igual, RN-ISO-03). */
export class ConsultarConferencia<Cx> extends CasoDeUsoFinanceiro<
  { faturaId: number },
  ConferenciaVisao,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsStatement<Cx>,
  ) {
    super(uow);
  }

  protected executarPara(
    { faturaId }: { faturaId: number },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<ConferenciaVisao>> {
    return montarConferencia(this.deps, cx, usuarioId, faturaId);
  }
}
