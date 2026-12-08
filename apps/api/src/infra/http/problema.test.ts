import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { ErroDeNegocio } from '../../shared-kernel';
import { responderProblema } from './problema';

describe('responderProblema', () => {
  test('mapeia tipo para status e preserva code', async () => {
    const a = new Hono();
    a.get('/', (c) =>
      responderProblema(
        c,
        new ErroDeNegocio('CONFLITO', 'FATURA_JA_IMPORTADA', 'Este PDF já foi importado.', { x: 1 }),
      ),
    );
    const res = await a.request('/');
    expect(res.status).toBe(409);
    expect(res.headers.get('content-type')).toStartWith('application/problem+json');
    const corpo = await res.json();
    expect(corpo).toMatchObject({
      type: 'about:blank',
      title: 'Este PDF já foi importado.',
      status: 409,
      code: 'FATURA_JA_IMPORTADA',
      detail: 'Este PDF já foi importado.',
      x: 1,
    });
  });

  test('MUITO_GRANDE vira 413 (RF-IMP)', async () => {
    const a = new Hono();
    a.get('/', (c) =>
      responderProblema(c, new ErroDeNegocio('MUITO_GRANDE', 'PLANILHA_MUITO_GRANDE', 'Grande demais.')),
    );
    const res = await a.request('/');
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ status: 413, code: 'PLANILHA_MUITO_GRANDE' });
  });
});
