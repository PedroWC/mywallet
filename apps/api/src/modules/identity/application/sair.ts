import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { ok, type Result } from '../../../shared-kernel';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { refreshToken: string | null };

/** Logout: revoga a família do refresh token do cookie, se houver. */
export class Sair<Cx> extends CasoDeUsoIdentity<Entrada, void, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<void>> {
    if (entrada.refreshToken === null) return ok(undefined);
    const repos = this.deps.repos(cx);
    const rt = await repos.refreshTokens.buscarPorHash(this.deps.tokens.hash(entrada.refreshToken));
    if (!rt) return ok(undefined);
    const agora = this.deps.relogio.agora();
    await repos.refreshTokens.revogarFamilia(rt.familiaId, agora);
    // M-07: o access token em circulação (até 15 min) não sobrevive ao logout.
    await repos.usuarios.invalidarAccessTokens(rt.usuarioId, agora);
    await this.auditar(cx, ctx, { acao: ACOES_AUDITORIA.AUTH_LOGOUT, atorId: rt.usuarioId });
    return ok(undefined);
  }
}
