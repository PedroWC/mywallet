import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, dataNoFuso, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { ParcelamentoVisao } from '../domain/parcelamento';
import { type DepsLedger, detalharVarios, type LancamentoDetalhado } from './deps';

export type DetalheParcelamento = { parcelamento: ParcelamentoVisao; parcelas: LancamentoDetalhado[] };

/** Parcelas com a marca de fatura fechada (RN-LAN-09) numa consulta só. */
export async function detalharParcelamento<Cx>(
  deps: DepsLedger<Cx>,
  cx: Cx,
  usuarioId: number,
  id: number,
  atual: Competencia,
): Promise<DetalheParcelamento | null> {
  const repos = deps.repos(cx, usuarioId);
  const parcelamento = await repos.parcelamentos.buscar(id, atual);
  if (!parcelamento) return null;
  const parcelas = await repos.lancamentos.daParcelamento(id);
  return { parcelamento, parcelas: await detalharVarios(deps, cx, usuarioId, parcelas) };
}

/** Competência de hoje no fuso do usuário. */
export async function competenciaAtual<Cx>(deps: DepsLedger<Cx>, cx: Cx, usuarioId: number) {
  const fuso = await deps.cadastros(cx, usuarioId).fuso();
  return Competencia.daData(dataNoFuso(deps.relogio.agora(), fuso));
}

/** HU-15: detalhe com as parcelas. */
export class ConsultarParcelamento<Cx> extends CasoDeUsoFinanceiro<{ id: number }, DetalheParcelamento, Cx> {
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
    const atual = await competenciaAtual(this.deps, cx, usuarioId);
    const d = await detalharParcelamento(this.deps, cx, usuarioId, id, atual);
    return d ? ok(d) : falha(naoEncontrado());
  }
}
