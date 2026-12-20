import type { GuardaDeCota } from '../../../application/cota';
import type { RepositoriosRegistry } from '../domain/repositorios';

export interface DepsRegistry<Cx> {
  /** ADR-18: ponto único do limite do plano; os casos de uso que criam recurso limitado o chamam. */
  guarda: GuardaDeCota<Cx>;
  repos: (cx: Cx, usuarioId: number) => RepositoriosRegistry;
}
