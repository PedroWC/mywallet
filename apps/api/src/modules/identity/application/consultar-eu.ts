import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import type { Usuario } from '../domain/usuario';
import { CasoDeUsoIdentity } from './deps';

type Saida = Pick<Usuario, 'id' | 'nome' | 'email' | 'papel'>;

/** Dados da conta do próprio usuário (`GET /eu`). */
export class ConsultarEu<Cx> extends CasoDeUsoIdentity<undefined, Saida, Cx> {
  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    _entrada: undefined,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Saida>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const u = await this.deps.repos(cx).usuarios.buscarPorId(ctx.usuarioId);
    return u ? ok({ id: u.id, nome: u.nome, email: u.email, papel: u.papel }) : falha(sessaoInvalida());
  }
}
