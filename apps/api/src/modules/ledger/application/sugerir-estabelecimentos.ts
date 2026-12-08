import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { normalizarEstabelecimento, ok, type Result } from '../../../shared-kernel';
import type { SugestaoEstabelecimento } from '../domain/repositorios';
import type { DepsLedger } from './deps';

export const LIMITE_SUGESTOES = 5;

/** HU-10 #1 / RF-LAN-05/06. */
export class SugerirEstabelecimentos<Cx> extends CasoDeUsoFinanceiro<
  { prefixo: string },
  SugestaoEstabelecimento[],
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { prefixo }: { prefixo: string },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SugestaoEstabelecimento[]>> {
    const n = normalizarEstabelecimento(prefixo);
    if (n === '') return ok([]);
    return ok(await this.deps.repos(cx, usuarioId).lancamentos.sugerir(n, LIMITE_SUGESTOES));
  }
}
