import { describe, expect, test } from 'bun:test';
import { relogioFixo } from '../../shared-kernel';
import { agendarExpurgo } from './expurgo';
import type { Pool } from './pool';

function montar() {
  const chamadas = { execute: 0, commit: 0 };
  let falhar = false;
  const cx = {
    execute: async () => {
      chamadas.execute++;
      if (falhar) throw new Error('ORA-00942');
      return { rowsAffected: 3 };
    },
    commit: async () => void chamadas.commit++,
    rollback: async () => {},
    close: async () => {},
  };
  const pool = { getConnection: async () => cx } as unknown as Pool;
  const logs: Array<[string, object]> = [];
  const logger = {
    info: (o: object, m: string) => void logs.push([`info:${m}`, o]),
    warn: (o: object, m: string) => void logs.push([`warn:${m}`, o]),
  };
  return { chamadas, pool, logger, logs, falhar: () => (falhar = true) };
}
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('agendarExpurgo', () => {
  test('executa o expurgo no intervalo e parar() cancela', async () => {
    const m = montar();
    const e = agendarExpurgo({
      pool: m.pool,
      relogio: relogioFixo('2030-06-30T12:00:00Z'),
      logger: m.logger,
      intervaloMs: 10,
      atrasoInicialMs: 5,
    });
    await espera(60);
    e.parar();
    const n = m.chamadas.execute;
    expect(n).toBeGreaterThan(0);
    expect(m.logs.some(([k, o]) => k === 'info:expurgo de idempotencia' && 'removidas' in o)).toBe(true);
    await espera(40);
    expect(m.chamadas.execute).toBe(n);
  });

  test('falha vira aviso sem derrubar o processo', async () => {
    const m = montar();
    m.falhar();
    const e = agendarExpurgo({
      pool: m.pool,
      relogio: relogioFixo('2030-06-30T12:00:00Z'),
      logger: m.logger,
      intervaloMs: 1000,
      atrasoInicialMs: 1,
    });
    await espera(40);
    e.parar();
    expect(m.logs).toEqual([['warn:falha no expurgo de idempotencia', { erro: 'Error' }]]);
  });
});
