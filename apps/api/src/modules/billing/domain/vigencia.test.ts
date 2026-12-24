import { describe, expect, test } from 'bun:test';
import type { VigenciaDaConta } from '../../../application/vigencia-da-assinatura';
import type { PagamentoNaSequencia } from './periodo';
import { recalcularVigencia } from './vigencia';

const d = (iso: string) => new Date(iso);
const GRATUITO = 1;
const PESSOAL = 2;
const base: VigenciaDaConta = {
  planoId: GRATUITO,
  origem: 'PADRAO',
  gratisAte: null,
  pagoAte: null,
  fimEm: null,
  planoAposFimId: null,
  renovacaoCanceladaEm: null,
  testeUsadoEm: null,
};
const emTeste: VigenciaDaConta = {
  ...base,
  planoId: PESSOAL,
  origem: 'TESTE',
  gratisAte: d('2026-03-20T12:00:00Z'),
  fimEm: d('2026-03-20T12:00:00Z'),
  planoAposFimId: GRATUITO,
  testeUsadoEm: d('2026-03-06T12:00:00Z'),
};
const pagamento = (
  id: number,
  pagoEm: string,
  o: Partial<PagamentoNaSequencia> = {},
): PagamentoNaSequencia => ({
  id,
  planoId: PESSOAL,
  pagoEm: d(pagoEm),
  carenciaDias: 7,
  toleranciaDias: 7,
  inicioMinimo: null,
  ...o,
});
const recalcular = (
  atual: VigenciaDaConta,
  pagamentos: PagamentoNaSequencia[],
  agora = '2026-03-10T15:00:00Z',
) => recalcularVigencia({ atual, pagamentos, planoPadraoId: GRATUITO, agora: d(agora) }).vigencia;

describe('T2-O7 CA-V01/V03: da cobrança paga ao prazo da conta (RN-COB-03)', () => {
  test('T2-O7 CA-V01: o primeiro pagamento leva ao plano pago, com carência no fim e volta ao padrão', () => {
    expect(recalcular(base, [pagamento(1, '2026-03-10T15:00:00Z')])).toEqual({
      ...base,
      planoId: PESSOAL,
      origem: 'PAGA',
      pagoAte: d('2026-04-10T15:00:00Z'),
      fimEm: d('2026-04-17T15:00:00Z'),
      planoAposFimId: GRATUITO,
    });
  });

  test('T2-O7 CA-V01: pagar durante o teste do mesmo plano mantém os dias grátis', () => {
    const v = recalcular(emTeste, [
      pagamento(1, '2026-03-10T15:00:00Z', { inicioMinimo: emTeste.gratisAte }),
    ]);
    expect(v.pagoAte).toEqual(d('2026-04-20T12:00:00Z'));
    expect(v.gratisAte).toEqual(emTeste.gratisAte);
    expect(v.origem).toBe('PAGA');
  });

  test('T2-O7 CA-V01: comprar outro plano durante o teste encerra os dias grátis (decisão 22)', () => {
    const v = recalcular(emTeste, [pagamento(1, '2026-03-10T15:00:00Z', { planoId: 3 })]);
    expect(v).toMatchObject({ planoId: 3, gratisAte: null, pagoAte: d('2026-04-10T15:00:00Z') });
  });

  test('T2-O7 CA-H02: com a renovação cancelada não há carência; um novo pagamento só limpa por fora', () => {
    const v = recalcular({ ...base, origem: 'PAGA', renovacaoCanceladaEm: d('2026-03-09T00:00:00Z') }, [
      pagamento(1, '2026-03-10T15:00:00Z'),
    ]);
    expect(v.fimEm).toEqual(d('2026-04-10T15:00:00Z'));
  });
});

describe('T2-O7 CA-V06: estorno (RN-COB-06)', () => {
  const paga = recalcular(emTeste, [
    pagamento(1, '2026-03-10T15:00:00Z', { inicioMinimo: emTeste.gratisAte }),
  ]);

  test('T2-O7 CA-V06: sem cobrança nenhuma, o teste que restava volta a valer', () => {
    const v = recalcular(paga, [], '2026-03-12T00:00:00Z');
    expect(v).toEqual(emTeste);
  });

  test('T2-O7 CA-V06: a cortesia que restava volta como cortesia', () => {
    const v = recalcular({ ...paga, testeUsadoEm: null }, [], '2026-03-12T00:00:00Z');
    expect(v.origem).toBe('CORTESIA');
  });

  test('T2-O7 CA-V06: sem teste nem cortesia, volta ao plano padrão, sem prazo', () => {
    const v = recalcular(recalcular(base, [pagamento(1, '2026-03-10T15:00:00Z')]), []);
    expect(v).toEqual(base);
  });

  test('T2-O7 CA-V06: estorno tardio não mexe em conta que o admin já mudou de plano', () => {
    const mudada = { ...base, planoId: 9, pagoAte: d('2026-04-10T15:00:00Z') };
    expect(recalcular(mudada, [], '2026-08-01T00:00:00Z')).toEqual({ ...mudada, pagoAte: null });
    expect(recalcular(mudada, [pagamento(1, '2026-03-10T15:00:00Z')], '2026-08-01T00:00:00Z')).toEqual(
      mudada,
    );
  });

  test('T2-O7 CA-V05: cortesia dada depois do pago vencer e mais longa que ele não é encurtada', () => {
    const cortesia: VigenciaDaConta = {
      ...emTeste,
      origem: 'CORTESIA',
      gratisAte: d('2026-12-01T00:00:00Z'),
      fimEm: d('2026-12-01T00:00:00Z'),
    };
    const v = recalcular(cortesia, [pagamento(1, '2026-03-10T15:00:00Z')], '2026-08-01T00:00:00Z');
    expect(v).toEqual({ ...cortesia, pagoAte: d('2026-04-10T15:00:00Z') });
  });
});
