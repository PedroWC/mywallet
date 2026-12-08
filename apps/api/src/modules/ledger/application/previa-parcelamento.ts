import type { ParcelamentoEntrada } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { type DataCivil, dataNoFuso, ok, type Result } from '../../../shared-kernel';
import type { DadosLancamento } from '../domain/lancamento';
import { type DadosParcelamento, ParcelamentoFactory } from '../domain/parcelamento';
import type { DepsLedger } from './deps';
import { resolverReferencias } from './referencias';

export type PlanoParcelamento = {
  hoje: DataCivil;
  parcelamento: DadosParcelamento;
  parcelas: DadosLancamento[];
};

/** Mesmas validações e referências para prévia e criação (UC-08, RN-CAD-05, RN-LAN-10 só na compra). */
export async function planejarParcelamento<Cx>(
  deps: DepsLedger<Cx>,
  cx: Cx,
  usuarioId: number,
  dados: ParcelamentoEntrada,
): Promise<Result<PlanoParcelamento>> {
  const cadastros = deps.cadastros(cx, usuarioId);
  const hoje = dataNoFuso(deps.relogio.agora(), await cadastros.fuso());
  const refs = await resolverReferencias(cadastros, dados, {
    exigirAtivos: { meio: true, responsavel: true, categoria: true },
  });
  if (!refs.ok) return refs;
  const plano = ParcelamentoFactory.criar(dados, { hoje, meio: refs.valor.meio });
  if (!plano.ok) return plano;
  return ok({ hoje, ...plano.valor });
}

/** UC-08 passo 2: parcelas que seriam criadas; não grava nada. */
export class PreviaParcelamento<Cx> extends CasoDeUsoFinanceiro<ParcelamentoEntrada, PlanoParcelamento, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected executarPara(
    dados: ParcelamentoEntrada,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<PlanoParcelamento>> {
    return planejarParcelamento(this.deps, cx, usuarioId, dados);
  }
}
