import { falha, ok, type Result } from '../../../shared-kernel';
import { ultimoAdmin } from './erros';
import type { Usuario } from './usuario';

/** RN-USR-07: nunca ficar sem administrador ativo. */
export function verificarUltimoAdmin(
  alvo: Pick<Usuario, 'id' | 'papel' | 'status'>,
  idsAdminsAtivos: readonly number[],
): Result<void> {
  const alvoEhAdminAtivo = alvo.papel === 'ADMIN' && alvo.status === 'ATIVO';
  if (alvoEhAdminAtivo && idsAdminsAtivos.length === 1 && idsAdminsAtivos[0] === alvo.id) {
    return falha(ultimoAdmin());
  }
  return ok(undefined);
}
