import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { expiracaoDoConvite, statusDoConvite } from '../domain/convite';
import { conviteJaAceito, convitePendenteExistente, emailJaCadastrado } from '../domain/erros';
import { EmissorDeConvite } from './emissao-convite';

type Entrada = { conviteId: number; validadeDias: number };

/** HU-03 #6: novo token no mesmo registro; o anterior deixa de valer. Um pendente por e-mail. */
export class ReemitirConvite<Cx> extends EmissorDeConvite<Entrada, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx) {
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    const atual = await repos.convites.buscarPorId(entrada.conviteId);
    if (!atual) return falha(naoEncontrado());
    if (statusDoConvite(atual, agora) === 'ACEITO') return falha(conviteJaAceito());
    if (await repos.usuarios.existeEmail(atual.email)) return falha(emailJaCadastrado());
    if (await repos.convites.existePendente(atual.email, agora, atual.id)) {
      return falha(convitePendenteExistente());
    }

    const token = this.deps.tokens.gerar();
    const convite = await repos.convites.reemitir(atual.id, {
      tokenHash: token.hash,
      expiraEm: expiracaoDoConvite(agora, entrada.validadeDias),
    });
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.CONVITE_REEMITIDO,
      atorId: ctx.usuarioId,
      entidade: 'convite',
      entidadeId: convite.id,
      detalhe: { email: convite.email, validadeDias: entrada.validadeDias },
    });
    return ok(this.agendarEnvio(convite, token.claro, agora));
  }
}
