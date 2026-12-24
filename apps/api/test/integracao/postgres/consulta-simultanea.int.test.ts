import { describe, expect, test } from 'bun:test';
import { obterBancoDeTeste } from '../../support/postgres';

describe('guarda de consulta simultânea no mesmo cliente', () => {
  test('PG CA-02: duas consultas juntas no mesmo cliente falham', async () => {
    const { pool } = await obterBancoDeTeste();
    const cx = await pool.connect();
    try {
      const juntas = async () => {
        const primeira = cx.query('SELECT 1');
        try {
          return await Promise.all([primeira, cx.query('SELECT 2')]);
        } finally {
          await primeira;
        }
      };
      await expect(juntas()).rejects.toThrow('Consulta simultânea no mesmo cliente');
    } finally {
      cx.release();
    }
  });

  test('PG CA-02: no pool, em sequência e depois de um erro continuam permitidas', async () => {
    const { pool } = await obterBancoDeTeste();
    await Promise.all([pool.query('SELECT 1'), pool.query('SELECT 2')]);
    const cx = await pool.connect();
    try {
      await cx.query('BEGIN');
      await expect(cx.query('SELECT 1/0')).rejects.toThrow();
      await cx.query('ROLLBACK');
      expect((await cx.query('SELECT 3 AS n')).rows).toEqual([{ n: 3 }]);
    } finally {
      cx.release();
    }
  });
});
