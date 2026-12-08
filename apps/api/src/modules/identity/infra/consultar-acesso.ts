import type { Pool } from '../../../infra/oracle/pool';
import type { Papel, StatusUsuario } from '../domain/usuario';

/** Lê status e papel atuais em conexão própria (usado pelo middleware a cada requisição). */
export async function consultarAcesso(
  pool: Pool,
  usuarioId: number,
): Promise<{ status: StatusUsuario; papel: Papel } | null> {
  const cx = await pool.getConnection();
  try {
    const r = await cx.execute<{ STATUS: StatusUsuario; PAPEL: Papel }>(
      'SELECT status, papel FROM usuario WHERE id = :id',
      { id: usuarioId },
    );
    const l = r.rows?.[0];
    return l ? { status: l.STATUS, papel: l.PAPEL } : null;
  } finally {
    await cx.close();
  }
}
