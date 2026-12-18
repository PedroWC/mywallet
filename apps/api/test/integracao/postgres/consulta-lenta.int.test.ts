import { describe, expect, test } from 'bun:test';
import { executarComObservacao } from '../../../src/application/contexto-observacao';
import { criarPool } from '../../../src/infra/postgres/pool';
import { obterBancoDeTeste } from '../../support/postgres';

type Registro = { nivel: string; obj: Record<string, unknown>; msg: string };

function montar(opcoes: { consultaLentaMs: number; relogioDoMedidor?: () => number; logLanca?: boolean }) {
  return obterBancoDeTeste().then(({ url }) => {
    const logs: Registro[] = [];
    const logger = {
      warn: (obj: object, msg: string) => {
        if (opcoes.logLanca) throw new Error('logger quebrado');
        logs.push({ nivel: 'warn', obj: obj as Record<string, unknown>, msg });
      },
    };
    const pool = criarPool(url, { max: 2, logger, ...opcoes, ...(opcoes.logLanca ? {} : {}) });
    return { pool, logs };
  });
}
const lentos = (logs: Registro[]) => logs.filter((l) => l.msg === 'consulta lenta');

describe('medidor de consulta lenta (O-03)', () => {
  test('CA-34: consulta lenta dentro de caso de uso gera warn com nome, duração e SQL curto', async () => {
    const { pool, logs } = await montar({ consultaLentaMs: 50 });
    const sql = `SELECT pg_sleep(0.2), ${'1 + '.repeat(40)}1 AS x`;
    await executarComObservacao({ logger: () => undefined, casoDeUso: 'CriarLancamento' }, () =>
      pool.query(sql),
    );
    const [l] = lentos(logs);
    expect(l?.obj.caso_de_uso).toBe('CriarLancamento');
    expect(Number(l?.obj.duracao_ms)).toBeGreaterThanOrEqual(190);
    expect(String(l?.obj.consulta).length).toBeLessThanOrEqual(80);
    await pool.end();
  });

  test('CA-35: o valor do parâmetro nunca aparece no log', async () => {
    const { pool, logs } = await montar({ consultaLentaMs: 50 });
    await pool.query('SELECT pg_sleep(0.2), $1::text AS v', ['segredo-123']);
    expect(lentos(logs)).toHaveLength(1);
    expect(JSON.stringify(logs)).not.toContain('segredo-123');
    await pool.end();
  });

  test('CA-36: consulta rápida não registra nada', async () => {
    const { pool, logs } = await montar({ consultaLentaMs: 500 });
    await pool.query('SELECT 1');
    expect(logs).toHaveLength(0);
    await pool.end();
  });

  test('CA-37: fora de caso de uso o nome é fora-de-caso-de-uso', async () => {
    const { pool, logs } = await montar({ consultaLentaMs: 50 });
    await pool.query('SELECT pg_sleep(0.1)');
    expect(lentos(logs)[0]?.obj.caso_de_uso).toBe('fora-de-caso-de-uso');
    await pool.end();
  });

  test('CA-38: limiar 0 desliga a medição', async () => {
    const { pool, logs } = await montar({ consultaLentaMs: 0 });
    await pool.query('SELECT pg_sleep(0.1)');
    expect(logs).toHaveLength(0);
    await pool.end();
  });

  test('CA-39: consulta lenta que lança chega intacta ao chamador e é registrada', async () => {
    const { pool, logs } = await montar({ consultaLentaMs: 20 });
    const cx = await pool.connect();
    try {
      await cx.query('SET statement_timeout = 100');
      const erro = await cx.query('SELECT pg_sleep(1)').then(
        () => null,
        (e: unknown) => e as { code?: string },
      );
      expect(erro?.code).toBe('57014');
    } finally {
      cx.release();
    }
    expect(lentos(logs).some((l) => String(l.obj.consulta).includes('pg_sleep(1)'))).toBe(true);
    await pool.end();
  });

  test('CA-40: relógio ou logger que lançam não mudam o resultado da consulta', async () => {
    const a = await montar({
      consultaLentaMs: 1,
      relogioDoMedidor: () => {
        throw new Error('relógio quebrado');
      },
    });
    expect((await a.pool.query('SELECT 7 AS n')).rows[0]).toEqual({ n: 7 });
    await a.pool.end();

    const b = await montar({ consultaLentaMs: 1, logLanca: true });
    expect((await b.pool.query('SELECT pg_sleep(0.05), 8 AS n')).rows[0]).toMatchObject({ n: 8 });
    await b.pool.end();
  });
});
