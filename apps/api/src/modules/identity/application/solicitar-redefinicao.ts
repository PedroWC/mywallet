import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { EmailAddress, ok, type Result } from '../../../shared-kernel';
import { VALIDADE_REDEFINICAO_MS } from '../domain/convite';
import { CasoDeUsoIdentity } from './deps';
import { emailRedefinicao } from './mensagens-email';

type Entrada = { email: string };
type Saida = { usuarioId: number | null };

/** HU-02 #1: a resposta HTTP é a mesma exista ou não o e-mail. */
export class SolicitarRedefinicao<Cx> extends CasoDeUsoIdentity<Entrada, Saida, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<Saida>> {
    const email = EmailAddress.criar(entrada.email);
    if (!email.ok) return ok({ usuarioId: null });
    const repos = this.deps.repos(cx);
    const usuario = await repos.usuarios.buscarPorEmail(email.valor.valor);
    if (!usuario) return ok({ usuarioId: null });

    const ativo = usuario.status === 'ATIVO';
    if (ativo) {
      const agora = this.deps.relogio.agora();
      await repos.resetSenha.invalidarPendentes(usuario.id, agora);
      const token = this.deps.tokens.gerar();
      await repos.resetSenha.criar({
        usuarioId: usuario.id,
        tokenHash: token.hash,
        expiraEm: new Date(agora.getTime() + VALIDADE_REDEFINICAO_MS),
      });
      const msg = emailRedefinicao(`${this.deps.appUrl}/redefinir-senha/${token.claro}`);
      try {
        await this.deps.mail.enviar({ para: usuario.email, ...msg });
      } catch {
        // Falha de envio não desfaz o token; o admin pode gerar o link manualmente (HU-03).
      }
    }
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.AUTH_REDEFINICAO_SOLICITADA,
      atorId: null,
      alvoId: usuario.id,
      ...(ativo ? {} : { detalhe: { motivo: 'CONTA_SUSPENSA' } }),
    });
    return ok({ usuarioId: usuario.id });
  }
}
