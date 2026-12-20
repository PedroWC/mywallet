import { describe, expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { dividirEmPartesIguais, redistribuirProporcional } from './divisao';

describe('dividirEmPartesIguais (T2-O3 #10)', () => {
  test('T2-O3 #10 CA-D04: R$ 100,01 em três partes dá 33,34 + 33,34 + 33,33, a primeira do principal', () => {
    expect(dividirEmPartesIguais(10001, [7, 8, 9])).toEqual([
      { responsavelId: 7, valor: 3334 },
      { responsavelId: 8, valor: 3334 },
      { responsavelId: 9, valor: 3333 },
    ]);
  });

  test('divisão exata não deixa resto', () => {
    expect(dividirEmPartesIguais(10000, [1, 2]).map((p) => p.valor)).toEqual([5000, 5000]);
  });

  test('T2-O3 #10 CA-D03: para qualquer total e 2 a 10 partes, a soma é exata e a diferença é de no máximo 1 centavo', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 99_999_999_999 }),
        fc.integer({ min: 2, max: 10 }),
        (total, n) => {
          const partes = dividirEmPartesIguais(
            total,
            Array.from({ length: n }, (_, k) => k + 1),
          );
          const valores = partes.map((p) => p.valor);
          expect(valores.reduce((a, b) => a + b, 0)).toBe(total);
          expect(Math.max(...valores) - Math.min(...valores)).toBeLessThanOrEqual(1);
          // O resto vai para as primeiras partes: o principal nunca fica com menos que os demais.
          expect(valores[0]).toBe(Math.max(...valores));
        },
      ),
    );
  });

  test('sem responsáveis, nada a dividir', () => {
    expect(dividirEmPartesIguais(500, [])).toEqual([]);
  });
});

describe('redistribuirProporcional (T2-O3 #10, RN-DIV-04)', () => {
  test('mantém a proporção e a soma exata', () => {
    const r = redistribuirProporcional(
      [
        { responsavelId: 1, valor: 6000 },
        { responsavelId: 2, valor: 4000 },
      ],
      10001,
    );
    expect(r.reduce((s, p) => s + p.valor, 0)).toBe(10001);
    expect(r.map((p) => p.valor)).toEqual([6001, 4000]);
  });

  test('propriedade: a soma é sempre o novo total e nenhuma parte fica negativa', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 1_000_000 }), { minLength: 2, maxLength: 10 }),
        fc.integer({ min: 1, max: 99_999_999 }),
        (valores, novo) => {
          const partes = valores.map((valor, i) => ({ responsavelId: i + 1, valor }));
          const r = redistribuirProporcional(partes, novo);
          expect(r.reduce((s, p) => s + p.valor, 0)).toBe(novo);
          expect(r.every((p) => p.valor >= 0)).toBe(true);
        },
      ),
    );
  });
});

describe('redistribuirProporcional: piso de 1 centavo (T2-O3 #10 RN-DIV-04)', () => {
  test('parte pequena não zera ao reescalar', () => {
    const r = redistribuirProporcional(
      [
        { responsavelId: 1, valor: 1 },
        { responsavelId: 2, valor: 9999 },
      ],
      50,
    );
    expect(r.map((p) => p.valor)).toEqual([1, 49]);
    expect(r.reduce((s, p) => s + p.valor, 0)).toBe(50);
  });
  test('total igual ao número de partes dá 1 centavo para cada', () => {
    const r = redistribuirProporcional(
      [
        { responsavelId: 1, valor: 5000 },
        { responsavelId: 2, valor: 5000 },
      ],
      2,
    );
    expect(r.map((p) => p.valor)).toEqual([1, 1]);
  });
});
