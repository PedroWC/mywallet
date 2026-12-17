import { describe, expect, test } from 'bun:test';
import { montarLedger } from '../../support/ledger-http';
import { executar } from '../../support/postgres';

type Ledger = Awaited<ReturnType<typeof montarLedger>>;

let semeado: Promise<Ledger> | undefined;

/** Um usuário com 20 000 lançamentos em 700 dias, semeado uma vez para os dois testes. */
function comVinteMil(): Promise<Ledger> {
  semeado ??= (async () => {
    const l = await montarLedger({ comCredito: false });
    await executar(
      l.pool,
      `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, estabelecimento,
         estabelecimento_normalizado, valor, meio_pagamento_id, responsavel_id)
       SELECT :u::integer, 'DESPESA', DATE '2025-01-01' + MOD(g, 700),
         date_trunc('month', DATE '2025-01-01' + MOD(g, 700))::date,
         'Loja ' || MOD(g, 300), 'loja ' || MOD(g, 300), 12.34, :m::integer, :r::integer
       FROM generate_series(1, 20000) AS g`,
      { u: l.u.id, m: l.contaPropria, r: l.titular },
    );
    // Sem estatísticas o planejador escolhe planos ruins logo após a carga.
    await executar(l.pool, 'ANALYZE lancamento');
    return l;
  })();
  return semeado;
}

async function p95(l: Ledger, caminho: string, n: number): Promise<number> {
  await l.pedir('GET', caminho);
  const tempos: number[] = [];
  for (let i = 0; i < n; i++) {
    const inicio = performance.now();
    const res = await l.pedir('GET', caminho);
    tempos.push(performance.now() - inicio);
    expect(res.status).toBe(200);
  }
  tempos.sort((a, b) => a - b);
  return tempos[Math.ceil(tempos.length * 0.95) - 1] as number;
}

/** RNF-12: p95 < 300 ms com 20 mil lançamentos. Só roda com MEDIR_DESEMPENHO=1 (fora da CI). */
describe('Desempenho (RNF-12)', () => {
  test.skipIf(!process.env.MEDIR_DESEMPENHO)(
    'RNF-12: GET /lancamentos?competencia com 20 000 lançamentos tem p95 < 300 ms',
    async () => {
      const t = await p95(await comVinteMil(), '/lancamentos?competencia=2026-06', 30);
      console.log(`RNF-12 /lancamentos p95 = ${t.toFixed(1)} ms`);
      expect(t).toBeLessThan(300);
    },
    300_000,
  );

  test.skipIf(!process.env.MEDIR_DESEMPENHO)(
    'RNF-12: GET /mes/resumo com 20 000 lançamentos tem p95 < 300 ms',
    async () => {
      const t = await p95(await comVinteMil(), '/mes/resumo?competencia=2026-06', 20);
      console.log(`RNF-12 /mes/resumo p95 = ${t.toFixed(1)} ms`);
      expect(t).toBeLessThan(300);
    },
    300_000,
  );

  test.skipIf(!process.env.MEDIR_DESEMPENHO)(
    'RNF-12: GET /relatorios/anual e GET /reserva com 20 000 lançamentos têm p95 < 300 ms',
    async () => {
      const l = await comVinteMil();
      const anual = await p95(l, '/relatorios/anual?ano=2025', 20);
      const reserva = await p95(l, '/reserva', 20);
      console.log(
        `RNF-12 /relatorios/anual p95 = ${anual.toFixed(1)} ms; /reserva p95 = ${reserva.toFixed(1)} ms`,
      );
      expect(anual).toBeLessThan(300);
      expect(reserva).toBeLessThan(300);
    },
    300_000,
  );
});
