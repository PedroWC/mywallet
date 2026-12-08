import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { type DataCivil, dataNoFuso, ok, type Result } from '../../../shared-kernel';
import type { DepsLedger } from './deps';

export type PadroesLancamento = {
  meioPagamentoId: number | null;
  responsavelId: number | null;
  hoje: DataCivil;
};

/** Padrões do formulário: último meio ativo usado, senão o primeiro ativo; titular; hoje no fuso. */
export class ConsultarPadroes<Cx> extends CasoDeUsoFinanceiro<Record<string, never>, PadroesLancamento, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    _entrada: Record<string, never>,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<PadroesLancamento>> {
    const cadastros = this.deps.cadastros(cx, usuarioId);
    const meio =
      (await this.deps.repos(cx, usuarioId).lancamentos.ultimoMeioAtivoUsado()) ??
      (await cadastros.primeiroMeioAtivo());
    const titular = await cadastros.titular();
    const hoje = dataNoFuso(this.deps.relogio.agora(), await cadastros.fuso());
    return ok({ meioPagamentoId: meio, responsavelId: titular?.id ?? null, hoje });
  }
}
