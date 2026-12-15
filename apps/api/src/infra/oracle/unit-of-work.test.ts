import { describe, expect, test } from 'bun:test';
import { ok } from '../../shared-kernel';
import type { Pool } from './pool';
import { UnitOfWorkSerializavelOracle } from './unit-of-work';

function poolFalso() {
  const eventos: string[] = [];
  const pool = {
    getConnection: async () => ({
      commit: async () => void eventos.push('commit'),
      rollback: async () => void eventos.push('rollback'),
      close: async () => void eventos.push('close'),
    }),
  } as unknown as Pool;
  return { pool, eventos };
}

const ora8177 = Object.assign(new Error('ORA-08177'), { errorNum: 8177 });

describe('UnitOfWorkSerializavelOracle', () => {
  test('repete a unidade inteira, em conexão nova, quando vem ORA-08177', async () => {
    const { pool, eventos } = poolFalso();
    let chamadas = 0;
    const r = await new UnitOfWorkSerializavelOracle(pool).executar(async () => {
      chamadas += 1;
      if (chamadas < 3) throw ora8177;
      return ok('feito');
    });
    expect(r).toEqual(ok('feito'));
    expect(chamadas).toBe(3);
    expect(eventos).toEqual(['rollback', 'close', 'rollback', 'close', 'commit', 'close']);
  });

  test('desiste depois das tentativas e não repete outros erros', async () => {
    const { pool } = poolFalso();
    let chamadas = 0;
    const uow = new UnitOfWorkSerializavelOracle(pool, 2);
    await expect(
      uow.executar(async () => {
        chamadas += 1;
        throw ora8177;
      }),
    ).rejects.toBe(ora8177);
    expect(chamadas).toBe(2);
    chamadas = 0;
    const outro = Object.assign(new Error('ORA-00001'), { errorNum: 1 });
    await expect(
      uow.executar(async () => {
        chamadas += 1;
        throw outro;
      }),
    ).rejects.toBe(outro);
    expect(chamadas).toBe(1);
  });
});
