import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { type Convite, statusDoConvite } from '../domain/convite';
import { conviteInvalido } from '../domain/erros';
import type { RepositoriosIdentity } from '../domain/repositorios';
import type { Papel } from '../domain/usuario';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { token: string };
type Saida = { email: string; papel: Papel };

/** Convite utilizável: existe e está `PENDENTE` (HU-04 #1, #4). */
export async function buscarConviteValido(
  repos: RepositoriosIdentity,
  hash: string,
  agora: Date,
): Promise<Convite | null> {
  const convite = await repos.convites.buscarPorTokenHash(hash);
  return convite && statusDoConvite(convite, agora) === 'PENDENTE' ? convite : null;
}

export class ConsultarConvite<Cx> extends CasoDeUsoIdentity<Entrada, Saida, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(
    entrada: Entrada,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Saida>> {
    const convite = await buscarConviteValido(
      this.deps.repos(cx),
      this.deps.tokens.hash(entrada.token),
      this.deps.relogio.agora(),
    );
    return convite ? ok({ email: convite.email, papel: convite.papel }) : falha(conviteInvalido());
  }
}
