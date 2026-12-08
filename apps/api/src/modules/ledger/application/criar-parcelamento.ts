import type { ParcelamentoEntrada } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { type DetalheParcelamento, detalharParcelamento } from './consultar-parcelamento';
import type { DepsLedger } from './deps';
import { planejarParcelamento } from './previa-parcelamento';

/** HU-15 #1 / UC-08: parcelamento e N lançamentos na mesma UoW; parcelas não passam pelo alerta de duplicidade. */
export class CriarParcelamento<Cx> extends CasoDeUsoFinanceiro<ParcelamentoEntrada, DetalheParcelamento, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    dados: ParcelamentoEntrada,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<DetalheParcelamento>> {
    const plano = await planejarParcelamento(this.deps, cx, usuarioId, dados);
    if (!plano.ok) return plano;
    const repos = this.deps.repos(cx, usuarioId);
    const id = await repos.parcelamentos.criar(plano.valor.parcelamento);
    for (const p of plano.valor.parcelas) {
      await repos.lancamentos.inserir({ ...p, parcelamentoId: id });
    }
    const atual = Competencia.daData(plano.valor.hoje);
    const detalhe = await detalharParcelamento(repos, id, atual);
    return detalhe ? ok(detalhe) : falha(naoEncontrado());
  }
}
