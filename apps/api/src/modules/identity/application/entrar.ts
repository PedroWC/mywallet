import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { EmailAddress, ok, type Result } from '../../../shared-kernel';
import { contaSuspensa, credenciaisInvalidas, loginBloqueado } from '../domain/erros';
import { aposFalha, bloqueioTemporario } from '../domain/politica-de-login';
import { CasoDeUsoIdentity } from './deps';
import { type Desfecho, emitirSessao, recusado, type SessaoEmitida, sucesso } from './sessao';

/** Hash argon2id (mesmos parâmetros) para gastar o mesmo tempo quando o e-mail não existe. */
const HASH_FICTICIO =
  '$argon2id$v=19$m=19456,t=2,p=1$r/fTe8LLkTvecKNbGjh+DLF98gN/Tzp44o4NspbQ/zE$gKUU8N21+WjoOAnLHTPQGM9BNdBZVWoLq5Eq6I1MstY';

type Entrada = { email: string; senha: string; userAgent: string | null };
type MotivoFalha = 'SENHA_INCORRETA' | 'EMAIL_DESCONHECIDO' | 'BLOQUEIO_TEMPORARIO' | 'CONTA_SUSPENSA';

/** UC-01 / HU-01 / RN-USR-10. */
export class Entrar<Cx> extends CasoDeUsoIdentity<Entrada, Desfecho<SessaoEmitida>, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Desfecho<SessaoEmitida>>> {
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    const falhou = async (motivo: MotivoFalha, alvoId?: number) =>
      this.auditar(cx, ctx, {
        acao: ACOES_AUDITORIA.AUTH_LOGIN_FALHA,
        atorId: null,
        ...(alvoId === undefined ? {} : { alvoId }),
        detalhe: { motivo },
      });

    const email = EmailAddress.criar(entrada.email);
    const encontrado = email.ok ? await repos.usuarios.buscarPorEmail(email.valor.valor) : null;
    // Trava a linha para o contador de falhas não perder incrementos em tentativas paralelas.
    const usuario = encontrado ? await repos.usuarios.buscarPorIdParaAtualizar(encontrado.id) : null;
    if (!usuario) {
      await this.deps.hasher.verificar(entrada.senha, HASH_FICTICIO);
      await falhou('EMAIL_DESCONHECIDO');
      return ok(recusado(credenciaisInvalidas()));
    }

    const bloqueio = bloqueioTemporario(usuario, agora);
    if (bloqueio) {
      await falhou('BLOQUEIO_TEMPORARIO', usuario.id);
      return ok(recusado(loginBloqueado(bloqueio.segundosRestantes)));
    }

    if (!(await this.deps.hasher.verificar(entrada.senha, usuario.senhaHash))) {
      const novo = aposFalha(usuario, agora);
      await repos.usuarios.registrarFalhaLogin(usuario.id, novo.falhasLogin, novo.bloqueadoAte);
      await falhou('SENHA_INCORRETA', usuario.id);
      if (novo.bloqueou) {
        await this.auditar(cx, ctx, {
          acao: ACOES_AUDITORIA.AUTH_LOGIN_BLOQUEIO_TEMPORARIO,
          atorId: null,
          alvoId: usuario.id,
        });
      }
      return ok(recusado(credenciaisInvalidas()));
    }

    if (usuario.status === 'BLOQUEADO') {
      await falhou('CONTA_SUSPENSA', usuario.id);
      return ok(recusado(contaSuspensa()));
    }

    await repos.usuarios.registrarLoginOk(usuario.id, agora);
    const sessao = await emitirSessao(repos, this.deps, usuario, this.deps.tokens.novaFamilia(), {
      userAgent: entrada.userAgent,
      ip: ctx.ip ?? null,
    });
    await this.auditar(cx, ctx, { acao: ACOES_AUDITORIA.AUTH_LOGIN_OK, atorId: usuario.id });
    return ok(sucesso(sessao));
  }
}
