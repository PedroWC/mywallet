import type { Pool } from '../../../infra/postgres/pool';
import type { Papel, StatusUsuario } from '../domain/usuario';

/** Lê status e papel atuais em conexão própria (usado pelo middleware a cada requisição). */
export async function consultarAcesso(
  pool: Pool,
  usuarioId: number,
): Promise<{ status: StatusUsuario; papel: Papel } | null> {
  const r = await pool.query<{ status: StatusUsuario; papel: Papel }>(
    'SELECT status, papel FROM usuario WHERE id = $1',
    [usuarioId],
  );
  return r.rows[0] ?? null;
}
