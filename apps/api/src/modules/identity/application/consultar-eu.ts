import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import { CasoDeUsoIdentity } from './deps';
import { faltaAceite } from './estado-do-cadastro';
import type { UsuarioDaSessao } from './sessao';

/** Dados da conta do próprio usuário (`GET /eu`). */
export class ConsultarEu<Cx> extends CasoDeUsoIdentity<undefined, UsuarioDaSessao, Cx> {
  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    _entrada: undefined,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<UsuarioDaSessao>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const repos = this.deps.repos(cx);
    const u = await repos.usuarios.buscarPorId(ctx.usuarioId);
    if (!u) return falha(sessaoInvalida());
    const aceiteNecessario = await faltaAceite(repos, this.deps, u.id);
    return ok({ id: u.id, nome: u.nome, email: u.email, papel: u.papel, aceiteNecessario });
  }
}
