import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { parcelamentoCancelado } from '../domain/erros';
import { parcelasAfetadas } from '../domain/parcelamento';
import { competenciaAtual, type DetalheParcelamento, detalharParcelamento } from './consultar-parcelamento';
import type { DepsLedger } from './deps';

/** HU-15 #3 / RN-PAR-03, UC-08 A1: remove só as parcelas futuras não conferidas; o registro fica cancelado. */
export class CancelarParcelamento<Cx> extends CasoDeUsoFinanceiro<{ id: number }, DetalheParcelamento, Cx> {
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
  ): Promise<Result<DetalheParcelamento>> {
    const repos = this.deps.repos(cx, usuarioId);
    const atual = await repos.parcelamentos.buscarParaAtualizar(id);
    if (!atual) return falha(naoEncontrado());
    if (atual.canceladoEm !== null) return falha(parcelamentoCancelado());

    const hoje = await competenciaAtual(this.deps, cx, usuarioId);
    const gateway = this.deps.faturaFechada(cx, usuarioId);
    const remover: number[] = [];
    for (const p of parcelasAfetadas(await repos.lancamentos.daParcelamento(id), hoje)) {
      if (!(await gateway.emFaturaFechada(p.id))) remover.push(p.id);
    }
    await repos.lancamentos.excluirVarios(remover);
    await repos.parcelamentos.marcarCancelado(id);
    const d = await detalharParcelamento(repos, id, hoje);
    return d ? ok(d) : falha(naoEncontrado());
  }
}
