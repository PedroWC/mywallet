import { join } from 'node:path';
import { GenericContainer, Wait } from 'testcontainers';
import { aplicarMigracoes } from '../../src/infra/oracle/migrador';
import { criarPool } from '../../src/infra/oracle/pool';

type Pool = Awaited<ReturnType<typeof criarPool>>;
export type OracleDeTeste = { url: string; pool: Pool };

const DIRETORIO_MIGRACOES = join(import.meta.dir, '../../../../db/migrations');

let instancia: Promise<OracleDeTeste> | undefined;

async function iniciar(): Promise<OracleDeTeste> {
  let url = process.env.ORACLE_TEST_URL;
  if (!url) {
    const container = await new GenericContainer('gvenzl/oracle-free:23-slim-faststart')
      .withEnvironment({
        ORACLE_PASSWORD: 'test',
        APP_USER: 'extrato',
        APP_USER_PASSWORD: 'extrato',
      })
      .withExposedPorts(1521)
      .withWaitStrategy(Wait.forLogMessage('DATABASE IS READY TO USE!'))
      .withStartupTimeout(240_000)
      .start();
    url = `oracle://extrato:extrato@${container.getHost()}:${container.getMappedPort(1521)}/FREEPDB1`;
  }
  const pool = await criarPool(url, { min: 1, max: 4 });
  await aplicarMigracoes(pool, DIRETORIO_MIGRACOES);
  return { url, pool };
}

export function obterOracleDeTeste(): Promise<OracleDeTeste> {
  instancia ??= iniciar();
  return instancia;
}

/** Consulta avulsa para asserções (autocommit; colunas em MAIÚSCULAS). */
export async function consultar<T extends object>(
  pool: Pool,
  texto: string,
  binds: Record<string, unknown> = {},
): Promise<T[]> {
  const cx = await pool.getConnection();
  try {
    const r = await cx.execute<T>(texto, binds as never, { autoCommit: true });
    return r.rows ?? [];
  } finally {
    await cx.close();
  }
}
