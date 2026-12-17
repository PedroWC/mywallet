import { describe, expect, test } from 'bun:test';
import { montarLedger } from '../../support/ledger-http';

describe('entrada que o banco não representa (RN-ISO-02)', () => {
  test('id acima do int32 responde como inexistente, sem 500', async () => {
    const { pedir } = await montarLedger();
    const res = await pedir('GET', '/lancamentos/3000000000');
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(res.status).toBe((await pedir('GET', '/lancamentos/abc')).status);
  });

  test('byte nulo em texto é 400, não 500', async () => {
    const { pedir } = await montarLedger();
    const res = await pedir('POST', '/categorias', { nome: 'A\u0000B' });
    expect(res.status).toBe(400);
  });
});
