import { ok, type Result } from '../../../shared-kernel';
import { todasExistem, validarQuantidadePorLancamento } from '../domain/etiqueta';
import type { RepositorioEtiquetas } from '../domain/repositorios';

/** RN-ETQ-02 e RN-ISO-02: até 10 etiquetas, todas do próprio usuário (alheia = 404, nada gravado). */
export async function conferirEtiquetas(
  repo: RepositorioEtiquetas,
  ids: readonly number[],
): Promise<Result<void>> {
  const quantidade = validarQuantidadePorLancamento(ids);
  if (!quantidade.ok) return quantidade;
  if (ids.length === 0) return ok(undefined);
  return todasExistem(ids, await repo.existentes([...ids]));
}
