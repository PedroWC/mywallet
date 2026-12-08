import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import { planejarGeracao } from '../domain/geracao-fixos';
import { carregarContextoGeracao } from './contexto-geracao';
import type { DepsLedger } from './deps';

export type EntradaGerarFixos = { competencia: string };
export type SaidaGerarFixos = { competencia: string; criados: number; jaExistentes: number };

/**
 * UC-07 / HU-14: gera os fixos da competência de forma idempotente (RN-REC-01, RN-REC-05) numa só UoW (RNF-20).
 * Execuções simultâneas convergem pelo índice único: o perdedor soma em `jaExistentes`.
 */
export class GerarFixos<Cx> extends CasoDeUsoFinanceiro<EntradaGerarFixos, SaidaGerarFixos, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { competencia }: EntradaGerarFixos,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaGerarFixos>> {
    const repos = this.deps.repos(cx, usuarioId);
    const ctx = await carregarContextoGeracao(
      repos,
      this.deps.cadastros(cx, usuarioId),
      competencia,
      this.deps.relogio.agora(),
    );
    if (!ctx.ok) return ctx;
    const { planejados, jaExistentes } = planejarGeracao(ctx.valor.aplicaveis, ctx.valor);
    let criados = 0;
    let colisoes = 0;
    for (const p of planejados) {
      const id = await repos.lancamentos.inserirSeAusente(p.dados);
      if (id === null) colisoes++;
      else criados++;
    }
    return ok({
      competencia: ctx.valor.competencia.toString(),
      criados,
      jaExistentes: jaExistentes + colisoes,
    });
  }
}
