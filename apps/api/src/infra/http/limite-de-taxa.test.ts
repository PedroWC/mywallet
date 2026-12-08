import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { limitarTaxa } from './limite-de-taxa';

describe('limitarTaxa', () => {
  test('bloqueia após o máximo e libera na nova janela', async () => {
    let t = 0;
    const a = new Hono();
    a.use(limitarTaxa({ janelaMs: 1000, maximo: 2, chave: () => 'k', agora: () => t }));
    a.get('/', (c) => c.text('ok'));
    expect((await a.request('/')).status).toBe(200);
    expect((await a.request('/')).status).toBe(200);
    const bloqueada = await a.request('/');
    expect(bloqueada.status).toBe(429);
    expect(bloqueada.headers.get('retry-after')).toBe('1');
    expect((await bloqueada.json()).code).toBe('MUITAS_REQUISICOES');
    t = 1000;
    expect((await a.request('/')).status).toBe(200);
  });

  test('chave nula não limita', async () => {
    const a = new Hono();
    a.use(limitarTaxa({ janelaMs: 1000, maximo: 1, chave: () => null }));
    a.get('/', (c) => c.text('ok'));
    for (let i = 0; i < 3; i++) expect((await a.request('/')).status).toBe(200);
  });
});
