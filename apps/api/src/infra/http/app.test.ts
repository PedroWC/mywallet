import { describe, expect, test } from 'bun:test';
import { zValidator } from '@hono/zod-validator';
import { HTTPException } from 'hono/http-exception';
import pino from 'pino';
import { z } from 'zod';
import { criarLogger } from '../logger';
import { criarApp } from './app';
import { ganchoValidacao } from './problema';

const logger = pino({ level: 'silent' });

function app(prontidao: () => Promise<boolean> = async () => true) {
  return criarApp({ logger, prontidao });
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
