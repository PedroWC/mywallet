import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { EmailAddress, falha, ok, type Result } from '../../../shared-kernel';
import { expiracaoDoConvite } from '../domain/convite';
import { convitePendenteExistente, emailJaCadastrado } from '../domain/erros';
import type { Papel } from '../domain/usuario';
import { EmissorDeConvite } from './emissao-convite';

type Entrada = { email: string; papel: Papel; validadeDias: number };

/** HU-03 #1-#4 / RN-USR-02, RN-USR-05. */
export class CriarConvite<Cx> extends EmissorDeConvite<Entrada, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx) {
    const email = EmailAddress.criar(entrada.email);
    if (!email.ok) return email;
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    if (await repos.usuarios.existeEmail(email.valor.valor)) return falha(emailJaCadastrado());
    if (await repos.convites.existePendente(email.valor.valor, agora)) {
      return falha(convitePendenteExistente());
    }

    const token = this.deps.tokens.gerar();
    const convite = await repos.convites.criar({
      email: email.valor.valor,
      papel: entrada.papel,
      tokenHash: token.hash,
      expiraEm: expiracaoDoConvite(agora, entrada.validadeDias),
      criadoPor: ctx.usuarioId as number,
    });
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.CONVITE_CRIADO,
      atorId: ctx.usuarioId,
      entidade: 'convite',
      entidadeId: convite.id,
      detalhe: { email: convite.email, papel: convite.papel, validadeDias: entrada.validadeDias },
    });
    return ok(this.agendarEnvio(convite, token.claro, agora));
  }
}
