import { describe, expect, test } from 'bun:test';
import { obterOracleDeTeste } from '../../support/oracle';

async function ida(d: string): Promise<string | undefined> {
  const { pool } = await obterOracleDeTeste();
  const cx = await pool.getConnection();
  try {
    const r = await cx.execute<{ D: string }>(
      "SELECT TO_CHAR(TO_DATE(:d, 'YYYY-MM-DD'), 'YYYY-MM-DD') AS d FROM dual",
      { d },
    );
    return r.rows?.[0]?.D;
  } finally {
    await cx.close();
  }
}

describe('datas de negócio na fronteira Oracle', () => {
  test('DataCivil ida e volta via TO_DATE/TO_CHAR, independente do fuso do processo', async () => {
    expect(await ida('2028-02-29')).toBe('2028-02-29');
    expect(await ida('2026-12-31')).toBe('2026-12-31');
  });
});
