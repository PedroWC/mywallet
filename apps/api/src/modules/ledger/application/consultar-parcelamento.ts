import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, dataNoFuso, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { LancamentoVisao } from '../domain/lancamento';
import type { ParcelamentoVisao } from '../domain/parcelamento';
import type { RepositoriosLedger } from '../domain/repositorios';
import type { DepsLedger } from './deps';

export type DetalheParcelamento = { parcelamento: ParcelamentoVisao; parcelas: LancamentoVisao[] };

export async function detalharParcelamento(
  repos: RepositoriosLedger,
  id: number,
  atual: Competencia,
): Promise<DetalheParcelamento | null> {
  const parcelamento = await repos.parcelamentos.buscar(id, atual);
  if (!parcelamento) return null;
  return { parcelamento, parcelas: await repos.lancamentos.daParcelamento(id) };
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
    const d = await detalharParcelamento(this.deps.repos(cx, usuarioId), id, atual);
    return d ? ok(d) : falha(naoEncontrado());
  }
}
