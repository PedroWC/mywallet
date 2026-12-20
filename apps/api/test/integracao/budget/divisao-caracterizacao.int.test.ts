import { describe, expect, test } from 'bun:test';
import { montarLedger } from '../../support/ledger-http';

/**
 * T2-O3 D0 (CA-D10): registra o que as consultas por responsável devolvem para lançamentos SEM divisão.
 * Depois da divisão (D2) este teste precisa passar igual: lançamento não dividido continua como era.
 */
describe('T2-O3 D0 CA-D10: caracterização das consultas por responsável (sem divisão)', () => {
  test('resumo do mês, a receber e extrato do responsável para lançamentos de um só responsável', async () => {
    const l = await montarLedger();
    const mae = (await (await l.pedir('POST', '/responsaveis', { nome: 'Mãe' })).json()) as { id: number };
    const lancar = async (resp: number, tipo: string, valor: number, estab: string) =>
      expect(
        (
          await l.pedir('POST', '/lancamentos', {
            tipo,
            valor,
            estabelecimento: estab,
            meioPagamentoId: l.contaPropria,
            responsavelId: resp,
            data: '2026-12-05',
          })
        ).status,
      ).toBe(201);
    await lancar(l.titular, 'DESPESA', 10000, 'Mercado A');
    await lancar(mae.id, 'DESPESA', 4000, 'Farmácia');
    await lancar(mae.id, 'ESTORNO', 1000, 'Devolução');

    const resumo = (await (await l.pedir('GET', '/mes/resumo?competencia=2026-12')).json()) as Record<
      string,
      unknown
    >;
    expect(resumo).toMatchObject({
      despesas: 10000,
      saldo: -10000,
      aReceber: 3000,
      porMeio: [{ total: 13000 }],
      porResponsavel: [
        { nome: 'Ana Ledger', titular: true, total: 10000 },
        { nome: 'Mãe', titular: false, total: 3000 },
      ],
      porCategoria: [{ id: null, total: 13000 }],
      pendentesClassificacao: 3,
    });

    const aReceber = await (await l.pedir('GET', '/a-receber')).json();
    expect(aReceber).toMatchObject({
      itens: [{ responsavel: { id: mae.id }, saldo: 3000, situacao: 'DEVE_A_VOCE' }],
      totalAReceber: 3000,
    });

    const extrato = (await (await l.pedir('GET', `/a-receber/${mae.id}`)).json()) as {
      movimentos: { descricao: string; tipo: string; valor: number }[];
    };
    expect(extrato.movimentos.map((m) => [m.descricao, m.tipo, m.valor])).toEqual([
      ['Devolução', 'ESTORNO', 1000],
      ['Farmácia', 'DESPESA', 4000],
    ]);
  });

  test('com terceiros incluídos no saldo, a despesa da Mãe entra em despesas e saldo do mês', async () => {
    const l = await montarLedger();
    const prefs = (await (await l.pedir('GET', '/preferencias')).json()) as Record<string, unknown>;
    expect((await l.pedir('PUT', '/preferencias', { ...prefs, incluirTerceirosNoSaldo: true })).status).toBe(
      200,
    );
    const mae = (await (await l.pedir('POST', '/responsaveis', { nome: 'Mãe' })).json()) as { id: number };
    for (const [resp, valor, estab] of [
      [l.titular, 6000, 'Aluguel'],
      [mae.id, 2500, 'Remédio'],
    ] as const) {
      await l.pedir('POST', '/lancamentos', {
        valor,
        estabelecimento: estab,
        meioPagamentoId: l.contaPropria,
        responsavelId: resp,
        data: '2026-12-06',
      });
    }
    const resumo = (await (await l.pedir('GET', '/mes/resumo?competencia=2026-12')).json()) as {
      despesas: number;
      saldo: number;
    };
    expect(resumo).toMatchObject({ despesas: 8500, saldo: -8500 });
  });
});
