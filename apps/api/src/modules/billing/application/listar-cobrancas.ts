import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { ok, type Result } from '../../../shared-kernel';
import type { CobrancaComUsuario, FiltroDeCobrancas } from '../domain/repositorios';
import { CasoDeUsoBilling, type DepsBilling } from './deps';

export type PaginaDeCobrancas = { itens: CobrancaComUsuario[]; proximo: number | null };

async function pagina<Cx>(deps: DepsBilling<Cx>, cx: Cx, f: FiltroDeCobrancas): Promise<PaginaDeCobrancas> {
  const itens = await deps.repos(cx).cobrancas.listar({ ...f, limite: f.limite + 1 });
  const temMais = itens.length > f.limite;
  const mostrados = itens.slice(0, f.limite);
  return { itens: mostrados, proximo: temMais ? (mostrados.at(-1)?.id ?? null) : null };
}

/** C2: só as cobranças de quem está logado; o dono vem do token (RN-ISO-01). */
export class ListarMinhasCobrancas<Cx> extends CasoDeUsoBilling<
  { antesDe?: number | undefined; limite: number },
  PaginaDeCobrancas,
  Cx
> {
  protected override autorizar(_entrada: unknown, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    e: { antesDe?: number | undefined; limite: number },
    ctx: ContextoExecucao,
    cx: Cx,
  ) {
    return ok(await pagina(this.deps, cx, { ...e, usuarioId: ctx.usuarioId as number }));
  }
}

/** D-13: o admin vê a cobrança do serviço, nunca as finanças da pessoa. */
export class ListarCobrancasAdmin<Cx> extends CasoDeUsoBilling<FiltroDeCobrancas, PaginaDeCobrancas, Cx> {
  protected override autorizar(_entrada: FiltroDeCobrancas, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'COBRANCAS_VER');
  }

  protected override async executar(e: FiltroDeCobrancas, _ctx: ContextoExecucao, cx: Cx) {
    return ok(await pagina(this.deps, cx, e));
  }
}
