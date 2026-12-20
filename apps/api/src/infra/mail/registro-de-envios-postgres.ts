import type { DesfechoDeEnvio, RegistroDeEnvios } from '../../application/mail';
import type { Pool } from '../postgres/pool';

export class RegistroDeEnviosPostgres implements RegistroDeEnvios {
  constructor(private readonly pool: Pool) {}

  async registrar(d: DesfechoDeEnvio): Promise<void> {
    await this.pool.query(
      `INSERT INTO envio_email (usuario_id, tipo, status, tentativas, erro) VALUES ($1, $2, $3, $4, $5)`,
      [d.usuarioId, d.tipo, d.status, d.tentativas, d.erro],
    );
  }
}
