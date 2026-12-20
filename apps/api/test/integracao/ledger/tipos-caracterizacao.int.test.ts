import { describe, expect, test } from 'bun:test';
import type { LancamentoDto, ResumoMesDto } from '@extrato/shared';
import { montarLedger } from '../../support/ledger-http';

const corpo = async <T>(res: Response) => (await res.json()) as T;

/**
 * T2-O3 F7-0: caracterização do que o servidor faz hoje por tipo de lançamento, antes de F7-1 e F7-4
 * mudarem as regras. Onde a onda muda o comportamento, o teste correspondente é reescrito no mesmo
 * commit da mudança e o motivo vai no nome.
 */
describe('T2-O3 F7-0: caracterização dos tipos de lançamento', () => {
  test('RECEITA em cartão de crédito é aceita hoje e segue a competência do cartão (RN-LAN-03)', async () => {
    const { pedir, credito, titular } = await montarLedger();
    const res = await pedir('POST', '/lancamentos', {
      tipo: 'RECEITA',
      valor: 1000,
      estabelecimento: 'Freelancer João',
      meioPagamentoId: credito,
      responsavelId: titular,
      data: '2026-12-12',
    });
    expect(res.status).toBe(201);
    expect((await corpo<LancamentoDto>(res)).competencia).toBe('2027-01');
  });

  test('"Pendentes de classificação" conta hoje qualquer tipo sem categoria, inclusive receita e aporte (Q-5 não mexe nisto)', async () => {
    const { pedir, contaPropria, titular } = await montarLedger();
    const base = { valor: 1000, estabelecimento: 'Item', meioPagamentoId: contaPropria, responsavelId: titular };
    for (const tipo of ['DESPESA', 'RECEITA', 'APORTE_RESERVA', 'ESTORNO'] as const) {
      expect((await pedir('POST', '/lancamentos', { ...base, tipo, estabelecimento: tipo })).status).toBe(201);
    }
    const r = await corpo<ResumoMesDto>(await pedir('GET', '/mes/resumo?competencia=2026-12'));
    expect(r.pendentesClassificacao).toBe(4);
  });

  test('APORTE_RESERVA aceita hoje categoria e meio de pagamento obrigatório', async () => {
    const { pedir, contaPropria, titular, mercado } = await montarLedger();
    const ok = await pedir('POST', '/lancamentos', {
      tipo: 'APORTE_RESERVA',
      valor: 5000,
      estabelecimento: 'Reserva',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
      categoriaId: mercado,
    });
    expect(ok.status).toBe(201);
    const semMeio = await pedir('POST', '/lancamentos', {
      tipo: 'APORTE_RESERVA',
      valor: 5000,
      estabelecimento: 'Reserva 2',
      responsavelId: titular,
    });
    expect(semMeio.status).toBe(400);
  });

  test('pagoComReserva fora de DESPESA é recusado (CA-07, comportamento existente)', async () => {
    const { pedir, contaPropria, titular } = await montarLedger();
    const res = await pedir('POST', '/lancamentos', {
      tipo: 'RECEITA',
      valor: 1000,
      estabelecimento: 'Receita',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
      pagoComReserva: true,
    });
    expect(res.status).toBe(400);
  });
});
