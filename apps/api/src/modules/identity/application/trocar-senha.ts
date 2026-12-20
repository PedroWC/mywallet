import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { loginBloqueado, senhaAtualIncorreta, sessaoInvalida } from '../domain/erros';
import { aposFalha, bloqueioTemporario } from '../domain/politica-de-login';
import { validarSenha } from '../domain/senha';
import { CasoDeUsoIdentity } from './deps';
import { type Desfecho, recusado, sucesso } from './sessao';

type Entrada = { senhaAtual: string; novaSenha: string; refreshToken: string | null };

/**
 * HU-02 #4: troca a senha e encerra as outras sessões, preservando a atual.
 * RN-USR-10: senha atual errada conta no contador próprio da conta, que já não é o do login (5 falhas → 15 min); a recusa
 * é um desfecho RECUSADO para o contador ser gravado (commit).
 */
export class TrocarSenha<Cx> extends CasoDeUsoIdentity<Entrada, Desfecho<void>, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Desfecho<void>>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    const usuario = await repos.usuarios.buscarPorIdParaAtualizar(ctx.usuarioId);
    if (!usuario) return falha(sessaoInvalida());

    const bloqueio = bloqueioTemporario(usuario, agora);
    if (bloqueio) return ok(recusado(loginBloqueado(bloqueio.segundosRestantes)));

    if (!(await this.deps.hasher.verificar(entrada.senhaAtual, usuario.senhaHash))) {
      const novo = aposFalha(usuario, agora);
      await repos.usuarios.registrarFalhaLogin(usuario.id, novo.falhasLogin, novo.bloqueadoAte);
      if (novo.bloqueou) {
        await this.auditar(cx, ctx, {
          acao: ACOES_AUDITORIA.AUTH_LOGIN_BLOQUEIO_TEMPORARIO,
          atorId: usuario.id,
          alvoId: usuario.id,
          detalhe: { origem: 'TROCA_DE_SENHA' },
        });
      }
      return ok(recusado(senhaAtualIncorreta()));
    }
    const valida = validarSenha(entrada.novaSenha);
    if (!valida.ok) return valida;

    await repos.usuarios.atualizarSenha(usuario.id, await this.deps.hasher.gerar(entrada.novaSenha), agora);
    const atual = entrada.refreshToken
      ? await repos.refreshTokens.buscarPorHash(this.deps.tokens.hash(entrada.refreshToken))
      : null;
    const preservar =
      atual &&
      atual.usuarioId === usuario.id &&
      atual.revogadoEm === null &&
      atual.usadoEm === null &&
      agora.getTime() < atual.expiraEm.getTime()
        ? { familiaId: atual.familiaId }
        : undefined;
    await repos.refreshTokens.revogarTodasDoUsuario(usuario.id, agora, preservar);
    // M-07: a sessão atual renova pelo cookie; os demais access tokens deixam de valer na hora.
    await repos.usuarios.invalidarAccessTokens(usuario.id, agora);
    await this.auditar(cx, ctx, { acao: ACOES_AUDITORIA.AUTH_SENHA_TROCADA, atorId: usuario.id });
    return ok(sucesso(undefined));
  }
}
