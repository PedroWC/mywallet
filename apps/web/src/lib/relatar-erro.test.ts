import { beforeEach, describe, expect, test } from 'bun:test';
import type { ErroClienteEntrada } from '@extrato/shared';
import {
  CHAVE_FILA_ERROS,
  criarRelator,
  definirRelatorPadrao,
  instalarRelatoDeErros,
  TAMANHO_MAXIMO_FILA,
  TETO_POR_PAGINA,
} from './relatar-erro';

function montar(respostas: Array<number | null> = []) {
  const mem = new Map<string, string>();
  const enviados: Array<Record<string, unknown>> = [];
  let n = 0;
  let reentrou = 0;
  let emVoo = 0;
  const relator = criarRelator({
    armazenamento: {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => void mem.set(k, v),
      removeItem: (k) => void mem.delete(k),
    },
    enviar: async (corpo) => {
      emVoo += 1;
      if (emVoo > 1) reentrou += 1;
      enviados.push(corpo as never);
      await Promise.resolve();
      emVoo -= 1;
      const r = respostas.shift();
      return r === undefined ? 204 : r;
    },
    agora: () => new Date('2030-01-01T00:00:00Z'),
    novoId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    rota: () => '/lancamentos/123?mes=2030-01',
    versaoApp: 'abc1234',
  });
  const fila = () => JSON.parse(mem.get(CHAVE_FILA_ERROS) ?? '[]') as Array<{ id: string }>;
  return { relator, mem, enviados, fila, reentrou: () => reentrou };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

describe('relator de erros do navegador (M-14)', () => {
  beforeEach(() => {});

  test('grava na fila, envia e remove em 2xx; rota normalizada e versão presentes', async () => {
    const m = montar();
    m.relator.relatar({ origem: 'excecao', mensagem: 'boom', pilha: 'Error: boom\n  at a (x.js:1)' });
    expect(m.fila()).toHaveLength(1);
    await tick();
    expect(m.enviados).toHaveLength(1);
    expect(m.enviados[0]).toMatchObject({
      origem: 'excecao',
      rota: '/lancamentos/:id',
      versaoApp: 'abc1234',
    });
    expect(m.fila()).toHaveLength(0);
  });

  test('5xx e falha de rede mantêm na fila; 4xx remove', async () => {
    const m = montar([503]);
    m.relator.relatar({ origem: 'excecao', mensagem: 'a' });
    await tick();
    expect(m.fila()).toHaveLength(1);
    const r = montar([null]);
    r.relator.relatar({ origem: 'excecao', mensagem: 'b' });
    await tick();
    expect(r.fila()).toHaveLength(1);
    const q = montar([400]);
    q.relator.relatar({ origem: 'excecao', mensagem: 'c' });
    await tick();
    expect(q.fila()).toHaveLength(0);
  });

  test('reenviarPendentes manda o que sobrou', async () => {
    const m = montar([null]);
    m.relator.relatar({ origem: 'promessa', mensagem: 'x' });
    await tick();
    expect(m.fila()).toHaveLength(1);
    await m.relator.reenviarPendentes();
    expect(m.fila()).toHaveLength(0);
    expect(m.enviados).toHaveLength(2);
  });

  test('deduplica por mensagem e pilha; respeita o teto por página', async () => {
    const m = montar();
    for (let i = 0; i < 3; i++)
      m.relator.relatar({ origem: 'excecao', mensagem: 'igual', pilha: 'E\n at x' });
    for (let i = 0; i < 30; i++) m.relator.relatar({ origem: 'excecao', mensagem: `diferente ${i}` });
    await tick();
    expect(m.enviados).toHaveLength(TETO_POR_PAGINA);
  });

  test('ignora ruído: rede, abort, ResizeObserver, extensões e status de negócio', async () => {
    const m = montar();
    m.relator.relatar({ origem: 'promessa', mensagem: 'TypeError: Failed to fetch' });
    m.relator.relatar({ origem: 'promessa', mensagem: 'AbortError: The user aborted a request.' });
    m.relator.relatar({
      origem: 'excecao',
      mensagem: 'ResizeObserver loop completed with undelivered notifications',
    });
    m.relator.relatar({
      origem: 'excecao',
      mensagem: 'x',
      pilha: 'E\n at chrome-extension://abc/content.js:1',
    });
    for (const s of [0, 401, 403, 404, 409, 422, 429]) {
      m.relator.relatar({ origem: 'api', mensagem: `API ${s}`, statusHttp: s });
    }
    await tick();
    expect(m.enviados).toHaveLength(0);
    expect(m.fila()).toHaveLength(0);
  });

  test('origem api leva request_id e status, sem pilha', async () => {
    const m = montar();
    m.relator.relatar({
      origem: 'api',
      mensagem: 'API 500 X',
      requestId: 'req-1',
      statusHttp: 500,
      pilha: 'não deve ir',
    });
    await tick();
    expect(m.enviados[0]).toMatchObject({ origem: 'api', requestId: 'req-1', statusHttp: 500 });
    expect(m.enviados[0]).not.toHaveProperty('pilha');
  });

  test('fila limitada a 20 e nunca lança com armazenamento quebrado', async () => {
    const m = montar([...Array(40).fill(null)]);
    for (let i = 0; i < TAMANHO_MAXIMO_FILA + 5; i++) {
      m.relator.relatar({ origem: 'excecao', mensagem: `e${i}` });
    }
    expect(m.fila().length).toBeLessThanOrEqual(TAMANHO_MAXIMO_FILA);
    const quebrado = criarRelator({
      armazenamento: {
        getItem: () => {
          throw new Error('x');
        },
        setItem: () => {
          throw new Error('x');
        },
        removeItem: () => {
          throw new Error('x');
        },
      },
      enviar: async () => 204,
      agora: () => new Date(),
      novoId: () => '00000000-0000-4000-8000-000000000001',
      rota: () => '/',
      versaoApp: 'dev',
    });
    expect(() => quebrado.relatar({ origem: 'excecao', mensagem: 'a' })).not.toThrow();
  });
});

describe('instalarRelatoDeErros: rejeição de ErroApi (D-04, RNF-09)', () => {
  test('não vaza o detail do servidor e informa o status para o filtro de 4xx', async () => {
    const enviados: ErroClienteEntrada[] = [];
    definirRelatorPadrao(
      criarRelator({
        armazenamento: window.localStorage,
        enviar: async (c) => {
          enviados.push(c);
          return 202;
        },
        agora: () => new Date('2026-12-18T12:00:00Z'),
        novoId: () => crypto.randomUUID(),
        rota: () => '/lancamentos',
        versaoApp: 'teste',
      }),
    );
    instalarRelatoDeErros();
    const { ErroApi } = await import('./api');
    const ev = new Event('unhandledrejection') as Event & { reason: unknown };
    ev.reason = new ErroApi(500, 'ERRO_X', 'o abastecimento anterior tem 45.000 km');
    window.dispatchEvent(ev);
    for (let i = 0; i < 100 && !enviados.some((e) => e.mensagem === 'API 500 ERRO_X'); i++)
      await new Promise((r) => setTimeout(r, 10));
    definirRelatorPadrao(null);
    expect(JSON.stringify(enviados)).not.toContain('45.000');
    const meu = enviados.find((e) => e.mensagem === 'API 500 ERRO_X');
    expect(meu?.statusHttp).toBe(500);
  });
});
