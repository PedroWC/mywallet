import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { loginBloqueado, senhaIncorreta, sessaoInvalida } from '../domain/erros';
import { aposFalha, bloqueioTemporario } from '../domain/politica-de-login';
import { verificarUltimoAdmin } from '../domain/ultimo-admin';
import { CasoDeUsoIdentity } from './deps';
import { removerConta } from './remocao-de-conta';
import { type Desfecho, recusado, sucesso } from './sessao';

type Entrada = { senha: string };

/**
 * HU-27 #2 / RF-CFG-03: exclusão definitiva da própria conta, confirmada pela senha, numa única
 * transação. Só o `usuarioId` do token.
 * - RN-USR-10: senha errada conta no mesmo contador do login (5 falhas → 15 min); a recusa é um
 *   desfecho RECUSADO para o contador ser gravado (commit).
 * - RN-USR-07: o último ADMIN ativo não se exclui; os admins ativos são travados (FOR UPDATE)
 *   antes do alvo, como em `AlterarPapel`/`BloquearUsuario`, para duas exclusões simultâneas não
 *   deixarem o sistema sem administrador.
 * - Auditoria `CONTA_EXCLUIDA` só com ids (ator = alvo), sem detalhe nem e-mail.
 */
export class ExcluirMinhaConta<Cx> extends CasoDeUsoIdentity<Entrada, Desfecho<void>, Cx> {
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
    const adminsAtivos = await repos.usuarios.travarAdminsAtivos();
    const usuario = await repos.usuarios.buscarPorIdParaAtualizar(ctx.usuarioId);
    if (!usuario) return falha(sessaoInvalida());

    const bloqueio = bloqueioTemporario(usuario, agora);
    if (bloqueio) return ok(recusado(loginBloqueado(bloqueio.segundosRestantes)));

    if (!(await this.deps.hasher.verificar(entrada.senha, usuario.senhaHash))) {
      const novo = aposFalha(usuario, agora);
      await repos.usuarios.registrarFalhaLogin(usuario.id, novo.falhasLogin, novo.bloqueadoAte);
      if (novo.bloqueou) {
        await this.auditar(cx, ctx, {
          acao: ACOES_AUDITORIA.AUTH_LOGIN_BLOQUEIO_TEMPORARIO,
          atorId: usuario.id,
          alvoId: usuario.id,
          detalhe: { origem: 'EXCLUSAO_DE_CONTA' },
        });
      }
      return ok(recusado(senhaIncorreta()));
    }

    const permitido = verificarUltimoAdmin(usuario, adminsAtivos);
    if (!permitido.ok) return permitido;

    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.CONTA_EXCLUIDA,
      atorId: usuario.id,
      alvoId: usuario.id,
    });
    await removerConta(cx, usuario, { repos, dadosDoUsuario: this.deps.dadosDoUsuario });
    return ok(sucesso(undefined));
  }
}
