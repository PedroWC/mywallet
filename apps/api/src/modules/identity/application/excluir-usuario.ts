import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { confirmacaoInvalida } from '../domain/erros';
import { verificarUltimoAdmin } from '../domain/ultimo-admin';
import { CasoDeUsoIdentity } from './deps';
import { removerConta } from './remocao-de-conta';

type Entrada = { usuarioId: number; email: string };

/**
 * RF-USR-07 / HU-05 #3 e #6 / UC-04: o administrador exclui um usuário (ou a si mesmo, se houver
 * outro ADMIN ativo) digitando o e-mail dele como confirmação. Mesma remoção da exclusão da própria
 * conta (`removerConta`, mesma transação e mesma anonimização da auditoria).
 * - Travas na ordem de `AlterarPapel`/`BloquearUsuario`: admins ativos (por id) → alvo (RN-USR-07).
 * - O e-mail digitado chega normalizado pelo schema; é comparado com o do alvo normalizado.
 * - Auditoria `USUARIO_EXCLUIDO` só com ids (ator = admin, alvo), sem detalhe nem e-mail (RN-USR-08).
 */
export class ExcluirUsuario<Cx> extends CasoDeUsoIdentity<Entrada, void, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<void>> {
    const repos = this.deps.repos(cx);
    const adminsAtivos = await repos.usuarios.travarAdminsAtivos();
    const alvo = await repos.usuarios.buscarPorIdParaAtualizar(entrada.usuarioId);
    if (!alvo) return falha(naoEncontrado());
    if (entrada.email.trim().toLowerCase() !== alvo.email.trim().toLowerCase()) {
      return falha(confirmacaoInvalida());
    }
    const permitido = verificarUltimoAdmin(alvo, adminsAtivos);
    if (!permitido.ok) return permitido;

    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.USUARIO_EXCLUIDO,
      atorId: ctx.usuarioId,
      alvoId: alvo.id,
    });
    await removerConta(cx, alvo, { repos, dadosDoUsuario: this.deps.dadosDoUsuario });
    return ok(undefined);
  }
}
