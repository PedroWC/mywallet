import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { DepsLedger } from './deps';

export type EntradaAlterarSituacao = { id: number; ativa: boolean };

/** HU-13 #2 / RN-REC-04: pausar (`ativa false`) e retomar (`ativa true`); lançamentos já gerados não mudam. */
export class AlterarSituacaoRecorrencia<Cx> extends CasoDeUsoFinanceiro<EntradaAlterarSituacao, void, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { id, ativa }: EntradaAlterarSituacao,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<void>> {
    const repo = this.deps.repos(cx, usuarioId).recorrencias;
    if (!(await repo.buscarParaAtualizar(id))) return falha(naoEncontrado());
    await repo.definirAtiva(id, ativa);
    return ok(undefined);
  }
}
