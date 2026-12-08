import { describe, expect, test } from 'bun:test';
import { aguardarAte, criarBarreira } from './esperar';

describe('criarBarreira', () => {
  test('libera todos quando N chegam', async () => {
    const b = criarBarreira(2, { timeoutMs: 1000 });
    await expect(Promise.all([b.chegar(), b.chegar()])).resolves.toEqual([undefined, undefined]);
  });

  test('rejeita no timeout quando só N-1 chegam', async () => {
    const b = criarBarreira(3, { timeoutMs: 30 });
    const r = await Promise.allSettled([b.chegar(), b.chegar()]);
    expect(r.map((x) => (x.status === 'rejected' ? (x.reason as Error).message : 'ok'))).toEqual([
      'barreira: só 2 de 3 chegaram',
      'barreira: só 2 de 3 chegaram',
    ]);
  });
});

describe('aguardarAte', () => {
  test('resolve quando a condição vale e lança no timeout', async () => {
    let n = 0;
    await aguardarAte(() => ++n >= 3, { intervaloMs: 1 });
    expect(n).toBe(3);
    await expect(aguardarAte(() => false, { timeoutMs: 20, intervaloMs: 5 })).rejects.toThrow(
      'condição não atingida em 20 ms',
    );
  });
});
