import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { aplicarMigracoes } from '../../../src/infra/oracle/migrador';
import { obterOracleDeTeste } from '../../support/oracle';

describe('migrador', () => {
  test('aplica 001..005 uma única vez', async () => {
    const { pool } = await obterOracleDeTeste();
    const cx = await pool.getConnection();
    try {
      const versoes = await cx.execute<{ VERSAO: number }>('SELECT versao FROM schema_version');
      expect(versoes.rows?.map((r) => r.VERSAO)).toEqual(expect.arrayContaining([1, 2, 3, 4, 5]));
      const t = await cx.execute<{ N: number }>(
        "SELECT COUNT(*) AS n FROM user_tables WHERE table_name = 'LANCAMENTO'",
      );
      expect(t.rows?.[0]?.N).toBe(1);
    } finally {
      await cx.close();
    }
    const dir = join(import.meta.dir, '../../../../../db/migrations');
    expect(await aplicarMigracoes(pool, dir)).toEqual({ aplicadas: [] });
  });
});
