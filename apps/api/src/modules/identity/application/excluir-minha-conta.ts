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
 * - RN-USR-10: senha errada conta no contador próprio da conta, que já não é o do login (5 falhas → 15 min); a recusa é um
 *   desfecho RECUSADO para o contador ser gravado (commit).
 * - RN-USR-07: o último ADMIN ativo não se exclui; sendo ADMIN, os admins ativos são travados
 *   (FOR UPDATE) antes do alvo, como em `AlterarPapel`/`BloquearUsuario`, para duas exclusões
 *   simultâneas não deixarem o sistema sem administrador. USER não trava os admins.
 * - Senha errada também grava `AUTH_LOGIN_FALHA` (`motivo`, `origem`), como no login.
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
    // Ordem de travas igual à de AlterarPapel/BloquearUsuario (admins → alvo). Os admins só são
    // travados se o usuário é ADMIN, lido antes sem trava e reconferido depois dela.
    const lido = await repos.usuarios.buscarPorId(ctx.usuarioId);
    if (!lido) return falha(sessaoInvalida());
    let adminsAtivos = lido.papel === 'ADMIN' ? await repos.usuarios.travarAdminsAtivos() : null;
    const usuario = await repos.usuarios.buscarPorIdParaAtualizar(ctx.usuarioId);
    if (!usuario) return falha(sessaoInvalida());
    // Promovido entre a leitura e a trava (raro): trava os admins agora. A ordem fica invertida;
    // num deadlock o PostgreSQL aborta uma das transações e a exclusão falha sem remover nada.
    if (usuario.papel === 'ADMIN' && adminsAtivos === null) {
      adminsAtivos = await repos.usuarios.travarAdminsAtivos();
    }

    const bloqueio = bloqueioTemporario(usuario, agora);
    if (bloqueio) return ok(recusado(loginBloqueado(bloqueio.segundosRestantes)));

    if (!(await this.deps.hasher.verificar(entrada.senha, usuario.senhaHash))) {
      await this.auditar(cx, ctx, {
        acao: ACOES_AUDITORIA.AUTH_LOGIN_FALHA,
        atorId: null,
        alvoId: usuario.id,
        detalhe: { motivo: 'SENHA_INCORRETA', origem: 'EXCLUSAO_DE_CONTA' },
      });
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

    const permitido = verificarUltimoAdmin(usuario, adminsAtivos ?? []);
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
