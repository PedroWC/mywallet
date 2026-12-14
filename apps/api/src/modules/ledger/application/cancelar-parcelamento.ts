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
    // Trava as faturas ligadas às parcelas antes do parcelamento e das parcelas: mesma ordem
    // fatura → lançamento do statement (evita ORA-00060). `daParcelamento` filtra `usuario_id`.
    const fechadas = await this.deps
      .faturaFechada(cx, usuarioId)
      .travarEVerificar((await repos.lancamentos.daParcelamento(id)).map((p) => p.id));
    const atual = await repos.parcelamentos.buscarParaAtualizar(id);
    if (!atual) return falha(naoEncontrado());
    if (atual.canceladoEm !== null) return falha(parcelamentoCancelado());

    const hoje = await competenciaAtual(this.deps, cx, usuarioId);
    const afetadas = parcelasAfetadas(await repos.lancamentos.daParcelamento(id), hoje);
    const remover = afetadas.filter((p) => !fechadas.has(p.id)).map((p) => p.id);
    // RN-LAN-08: os itens ligados às parcelas removidas voltam a SO_NA_FATURA (não ficam órfãos).
    if (remover.length > 0) await this.deps.vinculoFatura(cx, usuarioId).desvincular(remover);
    await repos.lancamentos.excluirVarios(remover);
    await repos.parcelamentos.marcarCancelado(id);
    const d = await detalharParcelamento(this.deps, cx, usuarioId, id, hoje);
    return d ? ok(d) : falha(naoEncontrado());
  }
}
