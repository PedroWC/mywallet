import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import type { SessaoAtivaLinha } from '../domain/repositorios';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { refreshToken: string | null };
export type SessaoAtiva = SessaoAtivaLinha & { atual: boolean };

/** RF-AUT-08: sessões vivas do usuário do token; `atual` = família do cookie de refresh, se for dele. */
export class ListarSessoes<Cx> extends CasoDeUsoIdentity<Entrada, SessaoAtiva[], Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<SessaoAtiva[]>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const repos = this.deps.repos(cx);
    const linhas = await repos.refreshTokens.listarAtivasDoUsuario(ctx.usuarioId, this.deps.relogio.agora());
    const atual = await familiaDoCookie(this.deps, repos, entrada.refreshToken, ctx.usuarioId);
    return ok(linhas.map((l) => ({ ...l, atual: l.familiaId === atual })));
  }
}

/** Família do refresh token do cookie, só se ele pertence ao usuário (token alheio não identifica nada). */
export async function familiaDoCookie(
  deps: { tokens: { hash(claro: string): string } },
  repos: {
    refreshTokens: { buscarPorHash(h: string): Promise<{ usuarioId: number; familiaId: string } | null> };
  },
  refreshToken: string | null,
  usuarioId: number,
): Promise<string | null> {
  if (refreshToken === null) return null;
  const rt = await repos.refreshTokens.buscarPorHash(deps.tokens.hash(refreshToken));
  return rt && rt.usuarioId === usuarioId ? rt.familiaId : null;
}
