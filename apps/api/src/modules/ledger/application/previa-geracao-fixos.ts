import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import type { Centavos, DataCivil } from '../../../shared-kernel';
import { ok, type Result } from '../../../shared-kernel';
import { diaNaCompetencia } from '../domain/geracao-fixos';
import { cobre } from '../domain/recorrencia';
import { carregarContextoGeracao } from './contexto-geracao';
import type { DepsLedger } from './deps';

export type ItemPrevia = {
  recorrenciaId: number;
  descricao: string;
  data: DataCivil;
  valor: Centavos;
  valorVariavel: boolean;
  jaGerado: boolean;
};
export type SaidaPrevia = { competencia: string; itens: ItemPrevia[] };

/** UC-07 passo 2: o que seria gerado na competência, sem gravar nada. */
export class PreviaGeracaoFixos<Cx> extends CasoDeUsoFinanceiro<{ competencia: string }, SaidaPrevia, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { competencia }: { competencia: string },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaPrevia>> {
    const ctx = await carregarContextoGeracao(
      this.deps.repos(cx, usuarioId),
      this.deps.cadastros(cx, usuarioId),
      competencia,
      this.deps.relogio.agora(),
    );
    if (!ctx.ok) return ctx;
    const { competencia: c, aplicaveis, geradas, valoresAnteriores } = ctx.valor;
    const itens = aplicaveis
      .filter((r) => cobre(r, c))
      .map((r) => ({
        recorrenciaId: r.id,
        descricao: r.descricao,
        data: diaNaCompetencia(c, r.diaMes),
        valor: r.valorVariavel ? (valoresAnteriores.get(r.id) ?? r.valorPadrao) : r.valorPadrao,
        valorVariavel: r.valorVariavel,
        jaGerado: geradas.has(r.id),
      }));
    return ok({ competencia: c.toString(), itens });
  }
}
