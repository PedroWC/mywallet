import { describe, expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { calcularPeriodos, type PagamentoNaSequencia, somarMeses } from './periodo';

const DIA = 86_400_000;
const d = (iso: string) => new Date(iso);
const pagamento = (
  id: number,
  pagoEm: string,
  o: Partial<PagamentoNaSequencia> = {},
): PagamentoNaSequencia => ({
  id,
  planoId: 1,
  pagoEm: d(pagoEm),
  carenciaDias: 7,
  toleranciaDias: 7,
  inicioMinimo: null,
  ...o,
});
const limites = (ps: PagamentoNaSequencia[]) =>
  calcularPeriodos(ps).map((p) => [p.inicio.toISOString(), p.fim.toISOString()]);

describe('T2-O7 CA-V01: um pagamento vale um mês civil (RN-COB-02)', () => {
  test('T2-O7 CA-V01: sem período vigente, começa no pagamento e vai até um mês depois', () => {
    expect(limites([pagamento(1, '2026-03-10T15:00:00Z')])).toEqual([
      ['2026-03-10T15:00:00.000Z', '2026-04-10T15:00:00.000Z'],
    ]);
  });

  test('T2-O7 CA-V01: com teste ou cortesia ainda em vigor, começa no fim dela', () => {
    expect(
      limites([pagamento(1, '2026-03-10T15:00:00Z', { inicioMinimo: d('2026-03-20T12:00:00Z') })]),
    ).toEqual([['2026-03-20T12:00:00.000Z', '2026-04-20T12:00:00.000Z']]);
  });

  test('T2-O7 CA-V01: teste já vencido não atrasa nem adianta o início', () => {
    expect(
      limites([pagamento(1, '2026-03-10T15:00:00Z', { inicioMinimo: d('2026-03-01T12:00:00Z') })])[0]?.[0],
    ).toBe('2026-03-10T15:00:00.000Z');
  });

  test('T2-O7 CA-V01: pagamento adiantado soma no fim do período em vigor', () => {
    expect(limites([pagamento(1, '2026-03-10T15:00:00Z'), pagamento(2, '2026-04-05T09:00:00Z')])[1]).toEqual([
      '2026-04-10T15:00:00.000Z',
      '2026-05-10T15:00:00.000Z',
    ]);
  });

  test('T2-O7 CA-V02: pagar dentro da carência não escorrega a data', () => {
    expect(
      limites([pagamento(1, '2026-03-10T15:00:00Z'), pagamento(2, '2026-04-15T09:00:00Z')])[1]?.[0],
    ).toBe('2026-04-10T15:00:00.000Z');
  });

  test('T2-O7 CA-V02: depois da carência, ou com a renovação cancelada (tolerância 0), recomeça no pagamento', () => {
    const tarde = [pagamento(1, '2026-03-10T15:00:00Z'), pagamento(2, '2026-04-18T09:00:00Z')];
    expect(limites(tarde)[1]?.[0]).toBe('2026-04-18T09:00:00.000Z');
    const cancelada = [
      pagamento(1, '2026-03-10T15:00:00Z'),
      pagamento(2, '2026-04-12T09:00:00Z', { toleranciaDias: 0 }),
    ];
    expect(limites(cancelada)[1]?.[0]).toBe('2026-04-12T09:00:00.000Z');
  });

  test('T2-O7 CA-V02: quem começa em 31/01 vence no fim de fevereiro e volta ao dia 31', () => {
    const fins = calcularPeriodos([
      pagamento(1, '2026-01-31T15:00:00Z'),
      pagamento(2, '2026-02-20T15:00:00Z'),
      pagamento(3, '2026-03-20T15:00:00Z'),
    ]).map((p) => p.fim.toISOString().slice(0, 10));
    expect(fins).toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
  });

  test('T2-O7 CA-V02: o mês é o de Campo Grande, não o de UTC', () => {
    // 31/01 às 22h em Campo Grande já é 01/02 em UTC.
    expect(somarMeses(d('2026-02-01T02:00:00Z'), 1).toISOString()).toBe('2026-03-01T02:00:00.000Z');
  });

  test('T2-O7 CA-V01: outro plano começa sequência própria no pagamento', () => {
    expect(
      limites([
        pagamento(1, '2026-03-10T15:00:00Z'),
        pagamento(2, '2026-03-20T15:00:00Z', { planoId: 2 }),
      ])[1]?.[0],
    ).toBe('2026-03-20T15:00:00.000Z');
  });

  test('T2-O7 CA-V06: com um pagamento por mês, tirar o primeiro não tira os meses pagos depois', () => {
    const tres = [
      pagamento(1, '2026-03-10T15:00:00Z'),
      pagamento(2, '2026-04-10T15:00:00Z'),
      pagamento(3, '2026-05-10T15:00:00Z'),
    ];
    for (const pagas of [tres, tres.slice(1)]) {
      expect(calcularPeriodos(pagas).at(-1)?.fim.toISOString()).toBe('2026-06-10T15:00:00.000Z');
    }
    expect(calcularPeriodos(tres.slice(0, 2)).at(-1)?.fim.toISOString()).toBe('2026-05-10T15:00:00.000Z');
  });

  test('T2-O7 CA-V06: pagas adiantadas, sem a primeira de três a vigência encolhe um mês', () => {
    const tres = [
      pagamento(1, '2026-03-10T15:00:00Z'),
      pagamento(2, '2026-03-11T15:00:00Z'),
      pagamento(3, '2026-03-12T15:00:00Z'),
    ];
    expect(calcularPeriodos(tres).at(-1)?.fim.toISOString()).toBe('2026-06-10T15:00:00.000Z');
    expect(calcularPeriodos(tres.slice(1)).at(-1)?.fim.toISOString()).toBe('2026-05-11T15:00:00.000Z');
  });
});

describe('T2-O7 CA-V02: propriedades da sequência', () => {
  const inicio = fc
    .integer({ min: Date.UTC(2026, 0, 1), max: Date.UTC(2032, 0, 1) })
    .map((ms) => new Date(ms));

  test('T2-O7 CA-V02: N pagamentos em dia dão N períodos contíguos e terminam N meses depois do início', () => {
    fc.assert(
      fc.property(inicio, fc.integer({ min: 1, max: 36 }), fc.integer({ min: 0, max: 7 }), (i, n, atraso) => {
        const ps: PagamentoNaSequencia[] = [];
        let pagoEm = i;
        for (let k = 0; k < n; k++) {
          ps.push({ id: k, planoId: 1, pagoEm, carenciaDias: 7, toleranciaDias: 7, inicioMinimo: null });
          pagoEm = new Date(somarMeses(i, k + 1).getTime() + atraso * DIA);
        }
        const r = calcularPeriodos(ps);
        expect(r).toHaveLength(n);
        for (let k = 1; k < n; k++) expect(r[k]?.inicio).toEqual(r[k - 1]?.fim as Date);
        expect(r.at(-1)?.fim).toEqual(somarMeses(i, n));
      }),
    );
  });

  test('T2-O7 CA-V02: a ordem de chegada não muda o resultado', () => {
    fc.assert(
      fc.property(fc.array(inicio, { minLength: 1, maxLength: 12 }), (datas) => {
        const ps = datas.map((pagoEm, id) => ({
          id,
          planoId: 1,
          pagoEm,
          carenciaDias: 7,
          toleranciaDias: 7,
          inicioMinimo: null,
        }));
        expect(calcularPeriodos([...ps].reverse())).toEqual(calcularPeriodos(ps));
      }),
    );
  });
});
