import { describe, expect, test } from 'bun:test';
import { montarLedger } from '../../support/ledger-http';

/** RNF-12: p95 < 300 ms com 20 mil lançamentos. Só roda com MEDIR_DESEMPENHO=1 (fora da CI). */
describe('Desempenho da listagem (RNF-12)', () => {
  test.skipIf(!process.env.MEDIR_DESEMPENHO)(
    'RNF-12: GET /lancamentos?competencia com 20 000 lançamentos tem p95 < 300 ms',
    async () => {
      const { pool, u, contaPropria, titular, pedir } = await montarLedger({ comCredito: false });
      const cx = await pool.getConnection();
      try {
        await cx.execute(
          `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, estabelecimento,
             estabelecimento_normalizado, valor, meio_pagamento_id, responsavel_id)
           SELECT :u, 'DESPESA', DATE '2025-01-01' + MOD(LEVEL, 700),
             TRUNC(DATE '2025-01-01' + MOD(LEVEL, 700), 'MM'),
             'Loja ' || MOD(LEVEL, 300), 'loja ' || MOD(LEVEL, 300), 12.34, :m, :r
           FROM dual CONNECT BY LEVEL <= 20000`,
          { u: u.id, m: contaPropria, r: titular },
          { autoCommit: true },
        );
      } finally {
        await cx.close();
      }
      await pedir('GET', '/lancamentos?competencia=2026-06');
      const tempos: number[] = [];
      for (let i = 0; i < 30; i++) {
        const inicio = performance.now();
        const res = await pedir('GET', '/lancamentos?competencia=2026-06');
        tempos.push(performance.now() - inicio);
        expect(res.status).toBe(200);
      }
      tempos.sort((a, b) => a - b);
      const p95 = tempos[Math.ceil(tempos.length * 0.95) - 1] as number;
      console.log(`RNF-12 p95 = ${p95.toFixed(1)} ms`);
      expect(p95).toBeLessThan(300);
    },
    300_000,
  );
});
