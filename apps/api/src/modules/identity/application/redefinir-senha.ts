import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { linkInvalido } from '../domain/erros';
import { validarSenha } from '../domain/senha';
import { buscarResetValido } from './consultar-redefinicao';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { token: string; novaSenha: string };

/** HU-02 #2: define a nova senha e encerra todas as sessões do usuário. */
export class RedefinirSenha<Cx> extends CasoDeUsoIdentity<Entrada, void, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<void>> {
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    const reset = await buscarResetValido(repos, this.deps.tokens.hash(entrada.token), agora);
    if (!reset) return falha(linkInvalido());
    const valida = validarSenha(entrada.novaSenha);
    if (!valida.ok) return valida;
    if (!(await repos.resetSenha.consumir(reset.id, agora))) return falha(linkInvalido());

    await repos.usuarios.atualizarSenha(
      reset.usuarioId,
      await this.deps.hasher.gerar(entrada.novaSenha),
      agora,
    );
    await repos.refreshTokens.revogarTodasDoUsuario(reset.usuarioId, agora);
    await repos.usuarios.invalidarAccessTokens(reset.usuarioId, agora);
    // Redefinir pelo link sugere conta em risco: tokens de API criados antes não sobrevivem (ADR-15).
    await repos.tokensApi.revogarTodosDoUsuario(reset.usuarioId, agora);
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.AUTH_SENHA_REDEFINIDA,
      atorId: null,
      alvoId: reset.usuarioId,
    });
    return ok(undefined);
  }
}
