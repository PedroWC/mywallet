import { describe, expect, test } from 'bun:test';
import { consultar, obterBancoDeTeste } from '../../support/postgres';

async function ida(d: string): Promise<string | undefined> {
  const { pool } = await obterBancoDeTeste();
  const [l] = await consultar<{ D: string }>(
    pool,
    "SELECT TO_CHAR(TO_DATE(:d, 'YYYY-MM-DD'), 'YYYY-MM-DD') AS d",
    { d },
  );
  return l?.D;
}

describe('datas de negócio na fronteira do banco', () => {
  test('DataCivil ida e volta via TO_DATE/TO_CHAR, independente do fuso do processo', async () => {
    expect(await ida('2028-02-29')).toBe('2028-02-29');
    expect(await ida('2026-12-31')).toBe('2026-12-31');
  });

  test('coluna date lida direto continua texto (sem virar Date no fuso do processo)', async () => {
    const { pool } = await obterBancoDeTeste();
    const r = await pool.query<{ d: string }>("SELECT DATE '2026-12-31' AS d");
    expect(r.rows[0]?.d).toBe('2026-12-31');
  });
});
