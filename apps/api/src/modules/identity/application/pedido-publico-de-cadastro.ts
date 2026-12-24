import type { Auditor } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import type { ModoCadastro, TipoDeTermo } from '../domain/cadastro';
import { dominioDoEmail, ehEmailDescartavel } from '../domain/email-descartavel';
import {
  aceiteObrigatorio,
  cadastroFechado,
  captchaInvalido,
  emailDescartavel,
  muitosPedidos,
} from '../domain/erros';
import { caixaDoEmail, ehProvedorPublico } from '../domain/provedores-de-email';
import { CasoDeUsoIdentity, type DepsIdentity } from './deps';
import { lerModoEfetivo, versoesVigentes } from './estado-do-cadastro';

const UMA_HORA_MS = 3_600_000;
const UM_DIA_MS = 24 * UMA_HORA_MS;

export type PedidoPublico = {
  email: string;
  tokenCaptcha: string;
  /** Versões que a pessoa viu e aceitou na tela. */
  aceites: Partial<Record<TipoDeTermo, string>>;
};

/**
 * Pedido anônimo ligado ao cadastro (RN-ABE-01, RN-ABE-02, RN-TER-01). As barreiras correm antes da transação
 * da gravação: modo, aceite, e-mail descartável, CAPTCHA (serviço externo: não segura conexão do banco) e, por
 * último, os limites por domínio e por e-mail. O CAPTCHA vem antes dos limites para um robô não conseguir
 * esgotar a cota do domínio ou do e-mail de outra pessoa.
 */
export abstract class PedidoPublicoDeCadastro<
  Entrada extends PedidoPublico,
  Saida,
  Cx,
> extends CasoDeUsoIdentity<Entrada, Saida, Cx> {
  protected abstract readonly modoExigido: ModoCadastro;
  protected abstract readonly aceitesExigidos: readonly TipoDeTermo[];

  constructor(
    private readonly uowDoEstado: UnidadeDeTrabalho<Cx>,
    auditorDe: (cx: Cx) => Auditor,
    deps: DepsIdentity<Cx>,
  ) {
    super(uowDoEstado, auditorDe, deps);
  }

  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  override async rodar(entrada: Entrada, ctx: ContextoExecucao): Promise<Result<Saida>> {
    const liberado = await this.conferir(entrada);
    return liberado.ok ? super.rodar(entrada, ctx) : liberado;
  }

  private async conferir(p: PedidoPublico): Promise<Result<void>> {
    const { cadastro } = this.deps;
    const modo = await this.uowDoEstado.executar(async (cx) => {
      const repos = this.deps.repos(cx);
      return ok(await lerModoEfetivo(repos, this.deps, await repos.cadastro.lerConfiguracao()));
    });
    if (!modo.ok) return modo;
    const versoes = versoesVigentes(this.deps);
    if (modo.valor !== this.modoExigido || !versoes || !cadastro.captcha) return falha(cadastroFechado());
    if (this.aceitesExigidos.some((t) => p.aceites[t] !== versoes[t])) return falha(aceiteObrigatorio());
    if (ehEmailDescartavel(p.email)) return falha(emailDescartavel());
    if (!(await cadastro.captcha.verificar(p.tokenCaptcha))) return falha(captchaInvalido());
    return this.conferirLimites(p.email);
  }

  /** Contador fora do ar lança e vira 500: aqui a falha é fechada (E2). */
  private async conferirLimites(email: string): Promise<Result<void>> {
    const { contador, limites } = this.deps.cadastro;
    const agora = this.deps.relogio.agora().getTime();
    const porHora = ehProvedorPublico(email) ? limites.porProvedorHora : limites.porDominioHora;
    for (const [chave, janelaMs, maximo] of [
      [`cad-email:${caixaDoEmail(email)}`, UM_DIA_MS, limites.porEmailDia],
      [`cad-dominio:${dominioDoEmail(email)}`, UMA_HORA_MS, porHora],
    ] as const) {
      const j = await contador.somar(chave, janelaMs, agora);
      if (j.total > maximo) return falha(muitosPedidos(Math.max(1, Math.ceil(j.restanteMs / 1000))));
    }
    return ok(undefined);
  }
}
