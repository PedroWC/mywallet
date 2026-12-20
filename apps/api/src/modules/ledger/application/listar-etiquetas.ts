import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import type { EtiquetaResumo } from '../domain/etiqueta';
import type { DepsLedger } from './deps';

/** #8: etiquetas do usuário com quantidade e total do evento (RN-ETQ-03), por nome. */
export class ListarEtiquetas<Cx> extends CasoDeUsoFinanceiro<Record<string, never>, EtiquetaResumo[], Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    _entrada: Record<string, never>,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<EtiquetaResumo[]>> {
    return ok(await this.deps.repos(cx, usuarioId).etiquetas.listar());
  }
}
