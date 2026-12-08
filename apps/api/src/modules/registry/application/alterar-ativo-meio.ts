import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { MeioPagamento } from '../domain/meio-pagamento';
import type { DepsRegistry } from './deps';

export class AlterarAtivoMeio<Cx> extends CasoDeUsoFinanceiro<
  { id: number; ativo: boolean },
  MeioPagamento,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsRegistry<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: { id: number; ativo: boolean },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<MeioPagamento>> {
    const repos = this.deps.repos(cx, usuarioId);
    const atual = await repos.meios.buscar(entrada.id);
    if (!atual) return falha(naoEncontrado());
    await repos.meios.definirAtivo(entrada.id, entrada.ativo);
    return ok({ ...atual, ativo: entrada.ativo });
  }
}
