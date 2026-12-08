import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { senhaAtualIncorreta, sessaoInvalida } from '../domain/erros';
import { validarSenha } from '../domain/senha';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { senhaAtual: string; novaSenha: string; refreshToken: string | null };

/** HU-02 #4: troca a senha e encerra as outras sessões, preservando a atual. */
export class TrocarSenha<Cx> extends CasoDeUsoIdentity<Entrada, void, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<void>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    const usuario = await repos.usuarios.buscarPorIdParaAtualizar(ctx.usuarioId);
    if (!usuario) return falha(sessaoInvalida());
    if (!(await this.deps.hasher.verificar(entrada.senhaAtual, usuario.senhaHash))) {
      return falha(senhaAtualIncorreta());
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
    await this.auditar(cx, ctx, { acao: ACOES_AUDITORIA.AUTH_SENHA_TROCADA, atorId: usuario.id });
    return ok(undefined);
  }
}
