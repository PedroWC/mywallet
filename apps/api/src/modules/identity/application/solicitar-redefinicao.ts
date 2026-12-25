import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { EmailAddress, ok, type Result } from '../../../shared-kernel';
import { VALIDADE_REDEFINICAO_MS } from '../domain/convite';
import { CasoDeUsoIdentity } from './deps';
import { emailRedefinicao } from './mensagens-email';

const UMA_HORA_MS = 3_600_000;
/** Pedidos por e-mail e hora que geram link (RN-USR-15). */
export const LIMITE_REDEFINICOES_POR_HORA = 3;

type Entrada = { email: string };
type Saida = { usuarioId: number | null };

/**
 * HU-02 #1: a resposta HTTP é a mesma exista ou não o e-mail. RN-USR-15: acima do limite também, sem e-mail novo
 * e sem invalidar o último link enviado.
 */
export class SolicitarRedefinicao<Cx> extends CasoDeUsoIdentity<Entrada, Saida, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  /** A contagem fica fora da transação, para não segurar uma segunda conexão. */
  override async rodar(entrada: Entrada, ctx: ContextoExecucao): Promise<Result<Saida>> {
    const email = EmailAddress.criar(entrada.email);
    if (!email.ok) return ok({ usuarioId: null });
    const agora = this.deps.relogio.agora().getTime();
    const janela = await this.deps.cadastro.contador.somar(`redef:${email.valor.valor}`, UMA_HORA_MS, agora);
    return janela.total > LIMITE_REDEFINICOES_POR_HORA ? ok({ usuarioId: null }) : super.rodar(entrada, ctx);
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
      const para = usuario.email;
      // Depois do commit e sem esperar o SMTP: a resposta não denuncia pelo tempo de envio.
      // Se o envio falhar o token fica; o admin pode gerar o link manualmente (HU-03).
      this.aposCommit(
        () => this.deps.mail.enviar({ para, ...msg, tipo: 'REDEFINICAO', usuarioId: usuario.id }),
        {
          mensagem: 'Falha ao enviar o e-mail de redefinição de senha',
          extra: { usuarioId: usuario.id },
        },
      );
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
