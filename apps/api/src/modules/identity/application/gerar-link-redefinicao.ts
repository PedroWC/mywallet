import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirAlvoPermitido, exigirPermissao } from '../../../application/permissoes';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { VALIDADE_REDEFINICAO_MS } from '../domain/convite';
import { contaSuspensa, emailNaoConfigurado } from '../domain/erros';
import { CasoDeUsoIdentity, desfechoComTeto, TETO_ENVIO_EMAIL_MS } from './deps';
import { emailRedefinicao } from './mensagens-email';

type Entrada = { usuarioId: number };
/** `link` nulo: quem pediu não pode vê-lo (RN-PAP-03). */
type Saida = { link: string | null; expiraEm: Date; emailEnviado: boolean };

/**
 * RF-USR-05 / P-06: o link volta na resposta do ADMIN (que o repassa se o SMTP faltar). Quem tem o link entra na
 * conta, então os outros papéis dependem do e-mail e nunca o recebem (RN-PAP-03). O e-mail, se houver, sai depois do commit. Quem envia informa `emailEnviado` ao admin.
 */
export class GerarLinkRedefinicao<Cx> extends CasoDeUsoIdentity<Entrada, Saida, Cx> {
  private readonly envios = new WeakMap<Saida, Promise<boolean>>();

  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'CONTAS_ATENDER');
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<Saida>> {
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    const alvo = await repos.usuarios.buscarPorIdParaAtualizar(entrada.usuarioId);
    if (!alvo) return falha(naoEncontrado());
    const podeAgir = exigirAlvoPermitido(ctx, alvo.papel);
    if (!podeAgir.ok) return podeAgir;
    if (alvo.status === 'BLOQUEADO') return falha(contaSuspensa());
    const veOLink = ctx.papel === 'ADMIN';
    if (!veOLink && !this.deps.mail.disponivel) return falha(emailNaoConfigurado());

    await repos.resetSenha.invalidarPendentes(alvo.id, agora);
    const token = this.deps.tokens.gerar();
    const expiraEm = new Date(agora.getTime() + VALIDADE_REDEFINICAO_MS);
    await repos.resetSenha.criar({ usuarioId: alvo.id, tokenHash: token.hash, expiraEm });
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.USUARIO_LINK_REDEFINICAO_GERADO,
      atorId: ctx.usuarioId,
      alvoId: alvo.id,
      entidade: 'usuario',
      entidadeId: alvo.id,
    });

    const link = `${this.deps.appUrl}/redefinir-senha/${token.claro}`;
    const saida: Saida = { link: veOLink ? link : null, expiraEm, emailEnviado: false };
    if (this.deps.mail.disponivel) {
      const mensagem = emailRedefinicao(link);
      const para = alvo.email;
      let resolver: (enviado: boolean) => void = () => {};
      this.envios.set(
        saida,
        new Promise<boolean>((r) => {
          resolver = r;
        }),
      );
      this.aposCommit(
        async () => {
          try {
            await this.deps.mail.enviar({ para, ...mensagem, tipo: 'REDEFINICAO', usuarioId: alvo.id });
            resolver(true);
          } catch (erro) {
            resolver(false);
            throw erro;
          }
        },
        { mensagem: 'Falha ao enviar o e-mail de redefinição de senha', extra: { usuarioId: alvo.id } },
      );
    }
    return ok(saida);
  }

  override async rodar(entrada: Entrada, ctx: ContextoExecucao): Promise<Result<Saida>> {
    const r = await super.rodar(entrada, ctx);
    if (!r.ok) return r;
    const envio = this.envios.get(r.valor);
    if (!envio) return ok(r.valor);
    const teto = this.deps.tetoEnvioEmailMs ?? TETO_ENVIO_EMAIL_MS;
    return ok({ ...r.valor, emailEnviado: await desfechoComTeto(envio, teto) });
  }
}
