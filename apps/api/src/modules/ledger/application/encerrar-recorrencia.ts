import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { validarEncerramento } from '../domain/recorrencia';
import type { DepsLedger } from './deps';

export type EntradaEncerrarRecorrencia = { id: number; fimCompetencia: string };

/** HU-13 #3: o fim é inclusivo e não pode ser antes do início. */
export class EncerrarRecorrencia<Cx> extends CasoDeUsoFinanceiro<EntradaEncerrarRecorrencia, void, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { id, fimCompetencia }: EntradaEncerrarRecorrencia,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<void>> {
    const repo = this.deps.repos(cx, usuarioId).recorrencias;
    const atual = await repo.buscarParaAtualizar(id);
    if (!atual) return falha(naoEncontrado());
    const fim = Competencia.parse(fimCompetencia);
    if (!fim.ok) return fim;
    const valido = validarEncerramento(atual, fim.valor);
    if (!valido.ok) return valido;
    await repo.encerrar(id, valido.valor);
    return ok(undefined);
  }
}
