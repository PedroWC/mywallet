import type { RotasV1 } from './infra/http/app';
import type { Conexao } from './infra/oracle/conexao';
import { criarModuloIdentity, type DepsModuloIdentity } from './modules/identity/composicao';
import type { FaturaFechadaGateway } from './modules/ledger/domain/portas';
import { criarModuloRegistry } from './modules/registry/composicao';

export type DepsModulos = Omit<DepsModuloIdentity, 'onboarding'> & {
  faturaFechada?: (cx: Conexao, usuarioId: number) => FaturaFechadaGateway;
};

/** Raiz de composição: liga os módulos entre si (identity recebe o onboarding do registry). */
export function criarModulos(d: DepsModulos): { montarRotasV1(v1: RotasV1): void } {
  const registry = criarModuloRegistry({ pool: d.pool });
  const { faturaFechada: _faturaFechada, ...depsIdentity } = d;
  const identity = criarModuloIdentity({ ...depsIdentity, onboarding: registry.onboarding });
  return {
    montarRotasV1(v1) {
      identity.montarRotas(v1);
      registry.montarRotas(v1, identity.autenticado);
    },
  };
}
