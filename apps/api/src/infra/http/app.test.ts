import { describe, expect, test } from 'bun:test';
import { zValidator } from '@hono/zod-validator';
import { HTTPException } from 'hono/http-exception';
import pino from 'pino';
import { z } from 'zod';
import { ErroDeNegocio, naoEncontrado, relogioFixo } from '../../shared-kernel';
import { criarLogger } from '../logger';
import { criarApp } from './app';
import { ganchoValidacao } from './problema';
import { rotasSaude } from './saude';

const logger = pino({ level: 'silent' });

function app(prontidao: () => Promise<boolean> = async () => true) {
  return criarApp({ logger, prontidao, relogio: relogioFixo('2026-12-07T12:00:00Z') });
}

describe('criarApp', () => {
  test('GET /health responde ok com cabeçalhos de segurança e request id', async () => {
    const res = await app().request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
    expect(res.headers.get('x-request-id')).toBeTruthy();
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('strict-transport-security')).toContain('max-age=31536000');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  });

  test('GET /ready 200 quando pronto', async () => {
    const res = await app().request('/ready');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'pronto' });
  });

  test('GET /ready 503 quando prontidão é falsa ou lança', async () => {
    const a = await app(async () => false).request('/ready');
    expect(a.status).toBe(503);
    expect(await a.json()).toEqual({ status: 'indisponivel' });
    const b = await app(async () => {
      throw new Error('db fora');
    }).request('/ready');
    expect(b.status).toBe(503);
  });

  test('X-Request-Id válido é ecoado; inválido é substituído', async () => {
    const ok = await app().request('/health', { headers: { 'X-Request-Id': 'abc-12345678' } });
    expect(ok.headers.get('x-request-id')).toBe('abc-12345678');
    const ruim = await app().request('/health', { headers: { 'X-Request-Id': '<script>' } });
    expect(ruim.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('rota inexistente → 404 problem+json', async () => {
    const res = await app().request('/api/v1/nao-existe');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toStartWith('application/problem+json');
    expect((await res.json()).code).toBe('RECURSO_NAO_ENCONTRADO');
  });

  test('erro inesperado → 500 sem vazar detalhes', async () => {
    const a = app();
    a.get('/boom', () => {
      throw new Error('segredo interno');
    });
    const res = await a.request('/boom');
    const texto = await res.text();
    expect(res.status).toBe(500);
    expect(texto).not.toContain('segredo interno');
    expect(texto).not.toContain('stack');
    const corpo = JSON.parse(texto);
    expect(corpo.code).toBe('ERRO_INTERNO');
    expect(corpo.request_id).toBe(res.headers.get('x-request-id'));
  });

  test('validação zod → 400 ENTRADA_INVALIDA', async () => {
    const a = app();
    a.post('/v', zValidator('json', z.object({ valor: z.number() }), ganchoValidacao), (c) => c.json({}));
    const res = await a.request('/v', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(res.status).toBe(400);
    const corpo = await res.json();
    expect(corpo.code).toBe('ENTRADA_INVALIDA');
    expect(corpo.detail).toBe('Dados inválidos.');
    expect(corpo.erros[0].campo).toBe('valor');
  });
});

describe('criarLogger', () => {
  test('redige campos sensíveis', () => {
    const linhas: string[] = [];
    const l = criarLogger('info', { write: (s: string) => void linhas.push(s) });
    l.info({ req: { headers: { authorization: 'Bearer x' } }, senha: 'y' }, 'teste');
    const saida = linhas.join('');
    expect(saida).not.toContain('Bearer x');
    expect(saida).not.toContain('"y"');
  });
});

describe('erros do Hono', () => {
  test('JSON malformado → 400 ENTRADA_INVALIDA problem+json', async () => {
    const a = app();
    a.post('/v', zValidator('json', z.object({ valor: z.number() }), ganchoValidacao), (c) => c.json({}));
    const res = await a.request('/v', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{x',
    });
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toStartWith('application/problem+json');
    const corpo = await res.json();
    expect(corpo.code).toBe('ENTRADA_INVALIDA');
    expect(corpo.detail).toBe('Dados inválidos.');
  });

  test('HTTPException 413 → CORPO_MUITO_GRANDE', async () => {
    const a = app();
    a.get('/g', () => {
      throw new HTTPException(413);
    });
    const res = await a.request('/g');
    expect(res.status).toBe(413);
    expect((await res.json()).code).toBe('CORPO_MUITO_GRANDE');
  });
});

describe('ErroDeNegocio lançado', () => {
  test('throw ErroDeNegocio → status do tipo, code preservado e request_id', async () => {
    const a = app();
    a.get('/conflito', () => {
      throw new ErroDeNegocio('CONFLITO', 'FATURA_JA_IMPORTADA', 'Este PDF já foi importado.');
    });
    const res = await a.request('/conflito');
    expect(res.status).toBe(409);
    expect(res.headers.get('content-type')).toStartWith('application/problem+json');
    const corpo = await res.json();
    expect(corpo.code).toBe('FATURA_JA_IMPORTADA');
    expect(corpo.request_id).toBe(res.headers.get('x-request-id'));
  });

  test('throw naoEncontrado() → 404 RECURSO_NAO_ENCONTRADO', async () => {
    const a = app();
    a.get('/x', () => {
      throw naoEncontrado();
    });
    const res = await a.request('/x');
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('RECURSO_NAO_ENCONTRADO');
  });
});

describe('extensão de rotas v1', () => {
  test('montarRotasV1 injeta rotas antes de montar /api/v1', async () => {
    const a = criarApp({
      logger,
      prontidao: async () => true,
      relogio: relogioFixo('2026-12-07T12:00:00Z'),
      montarRotasV1: (v1) => {
        v1.get('/ping', (c) => c.json({ hoje: c.get('relogio').hoje() }));
      },
    });
    const res = await a.request('/api/v1/ping');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ hoje: '2026-12-07' });
  });
});

describe('Cache-Control em /api/v1', () => {
  test('RNF-05/RNF-09: toda resposta da API (sucesso, 404, erro de negócio e 500) leva no-store', async () => {
    const a = criarApp({
      logger,
      prontidao: async () => true,
      relogio: relogioFixo('2026-12-07T12:00:00Z'),
      montarRotasV1: (v1) => {
        v1.get('/ok', (c) => c.json({ ok: true }));
        v1.get('/texto', (c) => c.body('a;b', 200, { 'Content-Type': 'text/csv' }));
        v1.get('/negocio', () => {
          throw naoEncontrado();
        });
        v1.get('/boom', () => {
          throw new Error('x');
        });
      },
    });
    for (const caminho of ['/ok', '/texto', '/negocio', '/boom', '/nao-existe']) {
      const res = await a.request(`/api/v1${caminho}`);
      expect(res.headers.get('cache-control'), caminho).toBe('no-store');
    }
    expect((await a.request('/health')).headers.get('cache-control')).toBeNull();
  });
});

describe('prontidão com prazo', () => {
  test('GET /ready 503 quando a prontidão não responde dentro do prazo', async () => {
    const r = rotasSaude(() => new Promise<boolean>(() => {}), 50);
    const res = await r.request('/ready');
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'indisponivel' });
  });
});

describe('log de acesso', () => {
  function appComLog() {
    const linhas: string[] = [];
    const l = criarLogger('info', { write: (s: string) => void linhas.push(s) });
    const a = criarApp({
      logger: l,
      prontidao: async () => true,
      relogio: relogioFixo('2026-12-07T12:00:00Z'),
    });
    a.post('/eco', (c) => c.json({}));
    return { a, linhas };
  }

  test('linha de acesso carrega o request_id recebido no X-Request-Id', async () => {
    const { a, linhas } = appComLog();
    await a.request('/health', { headers: { 'X-Request-Id': 'abc-12345678' } });
    const acesso = linhas.find((l) => l.includes('"msg":"requisicao"'));
    expect(acesso).toContain('"request_id":"abc-12345678"');
  });

  test('RNF-11: corpo da requisição nunca vai para o log', async () => {
    const { a, linhas } = appComLog();
    await a.request('/eco', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ana@exemplo.com', segredo: 'valor-confidencial' }),
    });
    const saida = linhas.join('');
    expect(saida).toContain('"msg":"requisicao"');
    expect(saida).not.toContain('valor-confidencial');
    expect(saida).not.toContain('ana@exemplo.com');
  });
});

describe('violação de integridade do PostgreSQL sem tratamento (M-04)', () => {
  function appComRota(code?: string) {
    const linhas: string[] = [];
    const l = criarLogger('info', { write: (s: string) => void linhas.push(s) });
    const a = criarApp({
      logger: l,
      prontidao: async () => true,
      relogio: relogioFixo('2026-12-07T12:00:00Z'),
    });
    a.get('/falha', () => {
      throw Object.assign(new Error('Failing row contains (segredo 123)'), {
        ...(code ? { code } : {}),
        constraint: 'ck_x',
      });
    });
    return { a, linhas };
  }

  test('CA-01: 23514 vira 422 DADO_INCONSISTENTE sem texto do banco, log em warn', async () => {
    const { a, linhas } = appComRota('23514');
    const res = await a.request('/falha');
    expect(res.status).toBe(422);
    expect(res.headers.get('content-type')).toStartWith('application/problem+json');
    const texto = await res.text();
    expect(JSON.parse(texto).code).toBe('DADO_INCONSISTENTE');
    expect(texto).not.toContain('segredo');
    const registros = linhas.map(
      (x) => JSON.parse(x) as { level: number; constraint?: string; sqlstate?: string },
    );
    expect(registros.some((r) => r.level === 40 && r.constraint === 'ck_x' && r.sqlstate === '23514')).toBe(
      true,
    );
    expect(registros.some((r) => r.level >= 50)).toBe(false);
    expect(linhas.join('')).not.toContain('segredo');
  });

  for (const code of ['23502', '23503', '23505']) {
    test(`CA-02: ${code} também vira 422 DADO_INCONSISTENTE`, async () => {
      const res = await appComRota(code).a.request('/falha');
      expect(res.status).toBe(422);
      expect((await res.json()).code).toBe('DADO_INCONSISTENTE');
    });
  }

  test('CA-03: 22021 segue 400; 40001 e erro sem code seguem 500', async () => {
    expect((await appComRota('22021').a.request('/falha')).status).toBe(400);
    expect((await appComRota('40001').a.request('/falha')).status).toBe(500);
    expect((await appComRota().a.request('/falha')).status).toBe(500);
  });
});
