import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { umaPorVez } from './uma-por-vez';

describe('umaPorVez (RNF-08)', () => {
  test('a mesma chave espera a vez, outra chave passa, e uma falha não prende a fila', async () => {
    const ordem: string[] = [];
    const primeira = Promise.withResolvers<void>();
    const app = new Hono();
    app.get(
      '/',
      umaPorVez((c) => c.req.query('u') ?? null),
      async (c) => {
        const nome = c.req.query('nome') ?? '';
        ordem.push(`entrou ${nome}`);
        if (nome === 'a') await primeira.promise;
        if (nome === 'b') throw new Error('falhou');
        return c.text('ok');
      },
    );
    app.onError((_e, c) => c.text('erro', 500));
    const a = app.request('/?u=1&nome=a');
    const b = app.request('/?u=1&nome=b');
    const c = app.request('/?u=1&nome=c');
    expect((await app.request('/?u=2&nome=outra')).status).toBe(200);
    expect(ordem).toEqual(['entrou a', 'entrou outra']);
    primeira.resolve();
    expect((await Promise.all([a, b, c])).map((r) => r.status)).toEqual([200, 500, 200]);
    expect(ordem).toEqual(['entrou a', 'entrou outra', 'entrou b', 'entrou c']);
  });
});
