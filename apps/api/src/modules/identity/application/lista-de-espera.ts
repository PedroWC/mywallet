import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { EmailAddress, falha, ok, type Result } from '../../../shared-kernel';
import type { EntradaNaLista } from '../domain/cadastro';
import { expiracaoDoConvite } from '../domain/convite';
import { aceiteObrigatorio } from '../domain/erros';
import { CasoDeUsoIdentity } from './deps';
import { emailConvite } from './mensagens-email';
import { type PedidoPublico, PedidoPublicoDeCadastro } from './pedido-publico-de-cadastro';

const VALIDADE_DO_CONVITE_DIAS = 7;
/** Linhas mostradas ao admin; a contagem total vai em `aguardando` de `GET /admin/cadastro`. */
export const TETO_DA_LISTAGEM = 200;

/** A3 (CA-L03): repetido não duplica e a resposta é a mesma, tenha ou não conta (RN-USR-05). */
export class EntrarNaListaDeEspera<Cx> extends PedidoPublicoDeCadastro<PedidoPublico, void, Cx> {
  protected override readonly modoExigido = 'LISTA_DE_ESPERA';
  protected override readonly aceitesExigidos = ['PRIVACIDADE'] as const;

  protected override async executar(
    entrada: PedidoPublico,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<void>> {
    const email = EmailAddress.criar(entrada.email);
    if (!email.ok) return email;
    const versao = entrada.aceites.PRIVACIDADE;
    if (versao === undefined) return falha(aceiteObrigatorio());
    await this.deps.repos(cx).cadastro.entrarNaLista(email.valor.valor, versao, this.deps.relogio.agora());
    return ok(undefined);
  }
}

export class ListarListaDeEspera<Cx> extends CasoDeUsoIdentity<undefined, EntradaNaLista[], Cx> {
  protected override autorizar(_entrada: undefined, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected override async executar(_entrada: undefined, _ctx: ContextoExecucao, cx: Cx) {
    return ok(await this.deps.repos(cx).cadastro.listarEspera(TETO_DA_LISTAGEM));
  }
}

export type LiberacaoDaLista = {
  convites: { email: string; link: string; expiraEm: Date }[];
  /** Já tinham conta ou convite pendente: saem da lista sem convite novo. */
  semConvite: number;
};

/**
 * A3 (CA-L02): cada e-mail liberado vira um convite comum (RN-USR-02), na mesma transação. Vale acima do teto:
 * é decisão do admin. Os e-mails saem depois do commit, um de cada vez; os links voltam na resposta para o
 * caso de não haver SMTP.
 */
export class LiberarListaDeEspera<Cx> extends CasoDeUsoIdentity<{ ids: number[] }, LiberacaoDaLista, Cx> {
  protected override autorizar(_entrada: { ids: number[] }, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected override async executar(
    entrada: { ids: number[] },
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<LiberacaoDaLista>> {
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    const entradas = await repos.cadastro.travarAguardando(entrada.ids);
    const convites: LiberacaoDaLista['convites'] = [];
    for (const { email } of entradas) {
      if (await repos.usuarios.existeEmail(email)) continue;
      if (await repos.convites.existePendente(email, agora)) continue;
      const token = this.deps.tokens.gerar();
      const convite = await repos.convites.criar({
        email,
        papel: 'USER',
        tokenHash: token.hash,
        expiraEm: expiracaoDoConvite(agora, VALIDADE_DO_CONVITE_DIAS),
        criadoPor: ctx.usuarioId as number,
      });
      await this.auditar(cx, ctx, {
        acao: ACOES_AUDITORIA.CONVITE_CRIADO,
        atorId: ctx.usuarioId,
        entidade: 'convite',
        entidadeId: convite.id,
        detalhe: { email, papel: 'USER', validadeDias: VALIDADE_DO_CONVITE_DIAS, origem: 'LISTA_DE_ESPERA' },
      });
      convites.push({
        email,
        link: `${this.deps.appUrl}/convite/${token.claro}`,
        expiraEm: convite.expiraEm,
      });
    }
    await repos.cadastro.marcarLiberados(
      entradas.map((e) => e.id),
      agora,
    );
    if (entradas.length > 0) {
      await this.auditar(cx, ctx, {
        acao: ACOES_AUDITORIA.LISTA_DE_ESPERA_LIBERADA,
        atorId: ctx.usuarioId,
        entidade: 'lista_de_espera',
        detalhe: { liberados: entradas.length, convites: convites.length },
      });
    }
    this.enviarDepois(convites);
    return ok({ convites, semConvite: entradas.length - convites.length });
  }

  private enviarDepois(convites: LiberacaoDaLista['convites']): void {
    if (!this.deps.mail.disponivel || convites.length === 0) return;
    this.aposCommit(
      async () => {
        let falhas = 0;
        for (const { email, link, expiraEm } of convites) {
          try {
            await this.deps.mail.enviar({ para: email, ...emailConvite(link, expiraEm), tipo: 'CONVITE' });
          } catch {
            falhas += 1; // o desfecho de cada envio já fica em `envio_email`
          }
        }
        if (falhas > 0) throw new Error('envio parcial');
      },
      { mensagem: 'Falha ao enviar convites da lista de espera', extra: { convites: convites.length } },
    );
  }
}
