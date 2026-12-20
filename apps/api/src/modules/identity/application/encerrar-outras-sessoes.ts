import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import { CasoDeUsoIdentity } from './deps';
import { familiaDoCookie } from './listar-sessoes';

type Entrada = { refreshToken: string | null };

/** RF-AUT-08: encerra as sessões do usuário, menos a do cookie (sem cookie válido, todas). Travas: usuário → tokens. */
export class EncerrarOutrasSessoes<Cx> extends CasoDeUsoIdentity<Entrada, { encerradas: number }, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<{ encerradas: number }>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const repos = this.deps.repos(cx);
    const usuario = await repos.usuarios.buscarPorIdParaAtualizar(ctx.usuarioId);
    if (!usuario) return falha(sessaoInvalida());
    const atual = await familiaDoCookie(this.deps, repos, entrada.refreshToken, usuario.id);
    const agora = this.deps.relogio.agora();
    const vivas = await repos.refreshTokens.listarAtivasDoUsuario(usuario.id, agora);
    await repos.refreshTokens.revogarTodasDoUsuario(
      usuario.id,
      agora,
      atual ? { familiaId: atual } : undefined,
    );
    await repos.usuarios.invalidarAccessTokens(usuario.id, agora);
    const encerradas = vivas.filter((s) => s.familiaId !== atual).length;
    if (encerradas > 0) {
      await this.auditar(cx, ctx, {
        acao: ACOES_AUDITORIA.AUTH_SESSAO_ENCERRADA,
        atorId: usuario.id,
        alvoId: usuario.id,
        detalhe: { quantidade: encerradas },
      });
    }
    return ok({ encerradas });
  }
}
