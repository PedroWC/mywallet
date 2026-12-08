import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { linkInvalido } from '../domain/erros';
import type { RepositoriosIdentity, ResetSenha } from '../domain/repositorios';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { token: string };

/** Token de redefinição utilizável: existe, não foi usado e `agora < expiraEm` (HU-02 #3). */
export async function buscarResetValido(
  repos: RepositoriosIdentity,
  hash: string,
  agora: Date,
): Promise<ResetSenha | null> {
  const reset = await repos.resetSenha.buscarPorHash(hash);
  if (!reset || reset.usadoEm !== null || agora.getTime() >= reset.expiraEm.getTime()) return null;
  return reset;
}

export class ConsultarRedefinicao<Cx> extends CasoDeUsoIdentity<Entrada, void, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(entrada: Entrada, _ctx: ContextoExecucao, cx: Cx): Promise<Result<void>> {
    const reset = await buscarResetValido(
      this.deps.repos(cx),
      this.deps.tokens.hash(entrada.token),
      this.deps.relogio.agora(),
    );
    return reset ? ok(undefined) : falha(linkInvalido());
  }
}
