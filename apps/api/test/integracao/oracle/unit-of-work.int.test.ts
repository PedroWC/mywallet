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
    // Ações únicas por execução: o banco pode ser reaproveitado (ORACLE_TEST_URL).
    const sufixo = crypto.randomUUID().slice(0, 8);
    const aOk = `uow-ok-${sufixo}`;
    const aFalha = `uow-falha-${sufixo}`;
    const aErro = `uow-erro-${sufixo}`;
    const inserir = (acao: string) => (cx: import('oracledb').Connection) =>
      cx.execute('INSERT INTO auditoria (acao) VALUES (:acao)', { acao });

    await uow.executar(async (cx) => {
      await inserir(aOk)(cx);
      return ok(1);
    });
    expect(await contar(aOk)).toBe(1);

    const r = await uow.executar(async (cx) => {
      await inserir(aFalha)(cx);
      return falha('x');
    });
    expect(r.ok).toBe(false);
    expect(await contar(aFalha)).toBe(0);

    await expect(
      uow.executar(async (cx) => {
        await inserir(aErro)(cx);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await contar(aErro)).toBe(0);
  });
});
