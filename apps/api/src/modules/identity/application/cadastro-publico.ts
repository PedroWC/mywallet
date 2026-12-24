import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { EmailAddress, falha, ok, type Result } from '../../../shared-kernel';
import type { CadastroPendente } from '../domain/cadastro';
import { aceiteObrigatorio, cadastroFechado, tokenDeCadastroInvalido } from '../domain/erros';
import type { RepositoriosIdentity } from '../domain/repositorios';
import { validarSenha } from '../domain/senha';
import { CasoDeUsoIdentity } from './deps';
import { lerModoEfetivo } from './estado-do-cadastro';
import { emailCadastroJaExistente, emailConfirmarCadastro } from './mensagens-email';
import { type PedidoPublico, PedidoPublicoDeCadastro } from './pedido-publico-de-cadastro';
import { emitirSessao, type SessaoEmitida } from './sessao';

const VALIDADE_DO_LINK_MS = 24 * 3_600_000;

/**
 * A1 (RN-ABE-03, RN-ABE-04): guarda o pedido e envia o link. A resposta é a mesma exista ou não a conta; quem já
 * tem conta recebe só um aviso. Nome e senha ficam para a confirmação: se viessem aqui, alguém poderia pedir o
 * cadastro com o e-mail de outra pessoa e uma senha conhecida e esperar que ela confirmasse.
 */
export class SolicitarCadastro<Cx> extends PedidoPublicoDeCadastro<PedidoPublico, void, Cx> {
  protected override readonly modoExigido = 'ABERTO';
  protected override readonly aceitesExigidos = ['TERMOS', 'PRIVACIDADE'] as const;

  protected override async executar(
    entrada: PedidoPublico,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<void>> {
    const criado = EmailAddress.criar(entrada.email);
    if (!criado.ok) return criado;
    const { TERMOS, PRIVACIDADE } = entrada.aceites;
    if (TERMOS === undefined || PRIVACIDADE === undefined) return falha(aceiteObrigatorio());
    const para = criado.valor.valor;
    const repos = this.deps.repos(cx);
    if (await repos.usuarios.existeEmail(para)) {
      this.aposCommit(
        () => this.deps.mail.enviar({ para, ...emailCadastroJaExistente(this.deps.appUrl), tipo: 'AVISO' }),
        { mensagem: 'Falha ao enviar o aviso de cadastro existente' },
      );
      return ok(undefined);
    }
    const agora = this.deps.relogio.agora();
    const token = this.deps.tokens.gerar();
    await repos.cadastro.criarPendente({
      email: para,
      tokenHash: token.hash,
      versoes: { TERMOS, PRIVACIDADE },
      criadoEm: agora,
      expiraEm: new Date(agora.getTime() + VALIDADE_DO_LINK_MS),
    });
    const link = `${this.deps.appUrl}/confirmar-cadastro/${token.claro}`;
    this.aposCommit(() => this.deps.mail.enviar({ para, ...emailConfirmarCadastro(link), tipo: 'CONVITE' }), {
      mensagem: 'Falha ao enviar o link de confirmação de cadastro',
    });
    return ok(undefined);
  }
}

/** Pedido que ainda pode virar conta: não usado, não vencido e sem conta com o mesmo e-mail. */
async function buscarPendenteValido(
  repos: RepositoriosIdentity,
  tokenHash: string,
  agora: Date,
): Promise<CadastroPendente | null> {
  const p = await repos.cadastro.buscarPendente(tokenHash);
  if (!p || p.usadoEm !== null || p.expiraEm <= agora) return null;
  return (await repos.usuarios.existeEmail(p.email)) ? null : p;
}

/** Só quem tem o link vê o e-mail, para a tela mostrar de quem é a conta antes de pedir a senha. */
export class ConsultarCadastroPendente<Cx> extends CasoDeUsoIdentity<
  { token: string },
  { email: string },
  Cx
> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(entrada: { token: string }, _ctx: ContextoExecucao, cx: Cx) {
    const p = await buscarPendenteValido(
      this.deps.repos(cx),
      this.deps.tokens.hash(entrada.token),
      this.deps.relogio.agora(),
    );
    return p ? ok({ email: p.email }) : falha(tokenDeCadastroInvalido());
  }
}

type Confirmacao = { token: string; nome: string; senha: string; userAgent: string | null };

/**
 * A1 (RN-ABE-03): cria conta, assinatura padrão, cadastros iniciais, aceites e sessão numa transação só. A linha
 * da configuração fica travada até o commit, para duas confirmações não passarem do teto (RN-ABE-05); com o
 * cadastro fechado ou cheio o link não é consumido.
 */
export class ConfirmarCadastro<Cx> extends CasoDeUsoIdentity<Confirmacao, SessaoEmitida, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(
    entrada: Confirmacao,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<SessaoEmitida>> {
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    const pendente = await buscarPendenteValido(repos, this.deps.tokens.hash(entrada.token), agora);
    if (!pendente) return falha(tokenDeCadastroInvalido());
    const valida = validarSenha(entrada.senha);
    if (!valida.ok) return valida;
    // Antes da trava: o argon2 é lento de propósito e seguraria as outras confirmações.
    const senhaHash = await this.deps.hasher.gerar(entrada.senha);

    const config = await repos.cadastro.travarConfiguracao();
    if (!(await repos.cadastro.consumirPendente(pendente.id, agora))) return falha(tokenDeCadastroInvalido());
    // `falha` desfaz a transação, inclusive o consumo do link.
    if ((await lerModoEfetivo(repos, this.deps, config)) !== 'ABERTO') return falha(cadastroFechado());

    const nome = entrada.nome.trim();
    const criado = await repos.usuarios.criar({ email: pendente.email, nome, senhaHash, papel: 'USER' });
    if (!criado.ok) {
      return falha(criado.erro.code === 'EMAIL_JA_CADASTRADO' ? tokenDeCadastroInvalido() : criado.erro);
    }
    await this.deps.onboarding.garantir(cx, criado.valor, nome);
    await this.deps.cobranca.iniciarTeste(cx, criado.valor, agora);
    await repos.aceites.registrar(criado.valor, pendente.versoes, pendente.criadoEm);
    const sessao = await emitirSessao(
      repos,
      this.deps,
      { id: criado.valor, nome, email: pendente.email, papel: 'USER' },
      this.deps.tokens.novaFamilia(),
      { userAgent: entrada.userAgent, ip: ctx.ip ?? null },
    );
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.CADASTRO_CONFIRMADO,
      atorId: criado.valor,
      alvoId: criado.valor,
      detalhe: { termos: pendente.versoes.TERMOS, privacidade: pendente.versoes.PRIVACIDADE },
    });
    return ok(sessao);
  }
}
