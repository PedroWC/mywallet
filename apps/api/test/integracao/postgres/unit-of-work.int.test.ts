import { describe, expect, test } from 'bun:test';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { falha, ok } from '../../../src/shared-kernel';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';

async function contar(acao: string): Promise<number> {
  const { pool } = await obterBancoDeTeste();
  const [l] = await consultar<{ N: number }>(pool, 'SELECT COUNT(*) AS n FROM auditoria WHERE acao = :acao', {
    acao,
  });
  return l?.N ?? -1;
}

describe('UnitOfWorkPostgres', () => {
  test('ok faz commit; falha e exceção fazem rollback', async () => {
    const { pool } = await obterBancoDeTeste();
    const uow = new UnitOfWorkPostgres(pool);
    // Ações únicas por execução: o banco pode ser reaproveitado (POSTGRES_TEST_URL).
    const sufixo = crypto.randomUUID().slice(0, 8);
    const aOk = `uow-ok-${sufixo}`;
    const aFalha = `uow-falha-${sufixo}`;
    const aErro = `uow-erro-${sufixo}`;
    const inserir = (cx: Conexao, acao: string) =>
      executar(cx, 'INSERT INTO auditoria (acao) VALUES (:acao)', { acao });

    await uow.executar(async (cx) => {
      await inserir(cx, aOk);
      return ok(1);
    });
    expect(await contar(aOk)).toBe(1);

    const r = await uow.executar(async (cx) => {
      await inserir(cx, aFalha);
      return falha('x');
    });
    expect(r.ok).toBe(false);
    expect(await contar(aFalha)).toBe(0);

    await expect(
      uow.executar(async (cx) => {
        await inserir(cx, aErro);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await contar(aErro)).toBe(0);
  });
});
