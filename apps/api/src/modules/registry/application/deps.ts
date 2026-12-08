import type { RepositoriosRegistry } from '../domain/repositorios';

export interface DepsRegistry<Cx> {
  repos: (cx: Cx, usuarioId: number) => RepositoriosRegistry;
}
