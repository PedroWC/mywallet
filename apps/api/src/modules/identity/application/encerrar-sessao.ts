import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import { CasoDeUsoIdentity } from './deps';
import { familiaDoCookie } from './listar-sessoes';

type Entrada = { familiaId: string; refreshToken: string | null };

/**
 * RF-AUT-08: encerra uma sessão do próprio usuário. Família alheia, inexistente ou já encerrada
 * dá o mesmo `naoEncontrado` (RN-ISO-03). Pode encerrar a sessão atual; nesse caso devolve `atual`
 * para a HTTP limpar o cookie. Ordem de travas: usuário → tokens.
 */
export class EncerrarSessao<Cx> extends CasoDeUsoIdentity<Entrada, { atual: boolean }, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<{ atual: boolean }>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const repos = this.deps.repos(cx);
    const usuario = await repos.usuarios.buscarPorIdParaAtualizar(ctx.usuarioId);
    if (!usuario) return falha(sessaoInvalida());
    const n = await repos.refreshTokens.revogarFamiliaDoUsuario(
      usuario.id,
      entrada.familiaId,
      this.deps.relogio.agora(),
    );
    if (n === 0) return falha(naoEncontrado());
    const atual = await familiaDoCookie(this.deps, repos, entrada.refreshToken, usuario.id);
    const ehAtual = atual === entrada.familiaId;
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.AUTH_SESSAO_ENCERRADA,
      atorId: usuario.id,
      alvoId: usuario.id,
      detalhe: { quantidade: 1, atual: ehAtual },
    });
    return ok({ atual: ehAtual });
  }
}
