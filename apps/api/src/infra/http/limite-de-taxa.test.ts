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

  test('maximo pode ser uma função da requisição (limite por usuário)', async () => {
    const a = new Hono();
    a.use(
      limitarTaxa({
        janelaMs: 1000,
        maximo: (c) => Number(c.req.header('max')),
        chave: (c) => c.req.header('k') ?? null,
        agora: () => 0,
      }),
    );
    a.get('/', (c) => c.text('ok'));
    const pedir = (k: string, max: number) => a.request('/', { headers: { k, max: String(max) } });
    expect((await pedir('a', 1)).status).toBe(200);
    expect((await pedir('a', 1)).status).toBe(429);
    expect((await pedir('b', 2)).status).toBe(200);
    expect((await pedir('b', 2)).status).toBe(200);
    expect((await pedir('b', 2)).status).toBe(429);
  });

  test('chave nula não limita', async () => {
    const a = new Hono();
    a.use(limitarTaxa({ janelaMs: 1000, maximo: 1, chave: () => null }));
    a.get('/', (c) => c.text('ok'));
    for (let i = 0; i < 3; i++) expect((await a.request('/')).status).toBe(200);
  });

  test('maxChaves: com o Map cheio, a chave mais antiga é despejada', async () => {
    const a = new Hono();
    a.use(
      limitarTaxa({ janelaMs: 60_000, maximo: 1, maxChaves: 2, chave: (c) => c.req.header('k') ?? null }),
    );
    a.get('/', (c) => c.text('ok'));
    const pedir = (k: string) => a.request('/', { headers: { k } });
    expect((await pedir('a')).status).toBe(200);
    expect((await pedir('b')).status).toBe(200);
    expect((await pedir('c')).status).toBe(200);
    expect((await pedir('a')).status).toBe(200);
    expect((await pedir('c')).status).toBe(429);
  });

  test('janela renovada reposiciona a chave no fim da ordem de despejo', async () => {
    let t = 0;
    const a = new Hono();
    a.use(
      limitarTaxa({
        janelaMs: 1000,
        maximo: 1,
        maxChaves: 2,
        chave: (c) => c.req.header('k') ?? null,
        agora: () => t,
      }),
    );
    a.get('/', (c) => c.text('ok'));
    const pedir = (k: string) => a.request('/', { headers: { k } });
    expect((await pedir('a')).status).toBe(200);
    t = 500;
    expect((await pedir('b')).status).toBe(200);
    t = 1000; // 'a' expirou e é renovada: agora a mais antiga é 'b'
    expect((await pedir('a')).status).toBe(200);
    expect((await pedir('c')).status).toBe(200); // despeja 'b'
    expect((await pedir('a')).status).toBe(429);
  });
});
