import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { ok, type Result } from '../../../shared-kernel';
import {
  type CondicoesDeAbertura,
  type ConfiguracaoCadastro,
  type ModoCadastro,
  modoEfetivo,
  type TipoDeTermo,
} from '../domain/cadastro';
import type { RepositoriosIdentity } from '../domain/repositorios';
import { CasoDeUsoIdentity, type DepsIdentity } from './deps';

type DepsDoEstado = Pick<DepsIdentity<unknown>, 'cadastro' | 'mail'>;

export async function condicoesDeAbertura(
  repos: RepositoriosIdentity,
  deps: DepsDoEstado,
): Promise<CondicoesDeAbertura> {
  const padrao = (await repos.planos.listar()).find((p) => p.padrao);
  return {
    captcha: deps.cadastro.captcha !== null,
    termos: deps.cadastro.textosLegais !== null,
    smtp: deps.mail.disponivel,
    limitesDoPlanoPadrao: padrao?.limites ?? {},
  };
}

export async function lerModoEfetivo(
  repos: RepositoriosIdentity,
  deps: DepsDoEstado,
  config: ConfiguracaoCadastro,
): Promise<ModoCadastro> {
  return modoEfetivo(config, await repos.cadastro.contarContas(), await condicoesDeAbertura(repos, deps));
}

export function versoesVigentes(
  deps: Pick<DepsIdentity<unknown>, 'cadastro'>,
): Record<TipoDeTermo, string> | null {
  const t = deps.cadastro.textosLegais;
  return t && { TERMOS: t.TERMOS.versao, PRIVACIDADE: t.PRIVACIDADE.versao };
}

/** RN-TER-02: falta aceitar a versão vigente de algum dos dois textos. Sem termo vigente, nada a aceitar. */
export async function faltaAceite(
  repos: RepositoriosIdentity,
  deps: Pick<DepsIdentity<unknown>, 'cadastro'>,
  usuarioId: number,
): Promise<boolean> {
  const versoes = versoesVigentes(deps);
  return versoes !== null && !(await repos.aceites.aceitou(usuarioId, versoes));
}

export type EstadoPublicoDoCadastro = {
  modo: ModoCadastro;
  chaveCaptcha: string | null;
  versoes: Record<TipoDeTermo, string> | null;
};

/** `GET /cadastro/estado`: o que a tela pública precisa para decidir o que mostrar. Sem contagens. */
export class ConsultarEstadoCadastro<Cx> extends CasoDeUsoIdentity<undefined, EstadoPublicoDoCadastro, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(
    _entrada: undefined,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<EstadoPublicoDoCadastro>> {
    const repos = this.deps.repos(cx);
    return ok({
      modo: await lerModoEfetivo(repos, this.deps, await repos.cadastro.lerConfiguracao()),
      chaveCaptcha: this.deps.cadastro.captcha?.chavePublica ?? null,
      versoes: versoesVigentes(this.deps),
    });
  }
}
