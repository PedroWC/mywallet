import { describe, expect, test } from 'bun:test';
import { UnitOfWorkOracle } from '../../../src/infra/oracle/unit-of-work';
import { falha, ok } from '../../../src/shared-kernel';
import { obterOracleDeTeste } from '../../support/oracle';

async function contar(acao: string): Promise<number> {
  const { pool } = await obterOracleDeTeste();
  const cx = await pool.getConnection();
  try {
    const r = await cx.execute<{ N: number }>('SELECT COUNT(*) AS n FROM auditoria WHERE acao = :acao', {
      acao,
    });
    return r.rows?.[0]?.N ?? -1;
  } finally {
    await cx.close();
  }
}

describe('UnitOfWorkOracle', () => {
  test('ok faz commit; falha e exceção fazem rollback', async () => {
    const { pool } = await obterOracleDeTeste();
    const uow = new UnitOfWorkOracle(pool);
    const inserir = (acao: string) => (cx: import('oracledb').Connection) =>
      cx.execute('INSERT INTO auditoria (acao) VALUES (:acao)', { acao });

    await uow.executar(async (cx) => {
      await inserir('uow-ok')(cx);
      return ok(1);
    });
    expect(await contar('uow-ok')).toBe(1);

    const r = await uow.executar(async (cx) => {
      await inserir('uow-falha')(cx);
      return falha('x');
    });
    expect(r.ok).toBe(false);
    expect(await contar('uow-falha')).toBe(0);

    await expect(
      uow.executar(async (cx) => {
        await inserir('uow-erro')(cx);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await contar('uow-erro')).toBe(0);
  });
});
