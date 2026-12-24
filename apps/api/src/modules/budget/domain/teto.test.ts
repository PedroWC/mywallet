import { describe, expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { avaliarTetos } from './teto';

const teto = (categoriaId: number, nome: string, valor: number, ativa = true) => ({
  categoriaId,
  nome,
  ativa,
  teto: valor,
});

describe('avaliarTetos (RN-TET-05, RN-TET-06)', () => {
  test.each([
    [0, 'NEUTRO', 0],
    [7999, 'NEUTRO', 80],
    [8000, 'ATENCAO', 80],
    [10000, 'ATENCAO', 100],
    [10001, 'EXCEDIDO', 100],
  ] as const)('TETO CA-03: teto de R$ 100,00 com consumo de %i centavos → %s', (consumo, situacao, uso) => {
    expect(avaliarTetos([teto(1, 'Mercado', 10000)], new Map([[1, consumo]]))).toEqual([
      { categoriaId: 1, nome: 'Mercado', teto: 10000, consumo, uso, situacao },
    ]);
  });

  test('ordena pelo maior uso e desempata pelo nome, com acento em ordem alfabética', () => {
    const r = avaliarTetos(
      [teto(1, 'Zoológico', 10000), teto(2, 'Água', 10000), teto(3, 'Lazer', 10000), teto(4, 'Bar', 10000)],
      new Map([
        [1, 5000],
        [2, 5000],
        [3, 9000],
        [4, 5000],
      ]),
    );
    expect(r.map((t) => t.nome)).toEqual(['Lazer', 'Água', 'Bar', 'Zoológico']);
  });

  test('a ordem usa o uso exato, não o percentual arredondado', () => {
    const r = avaliarTetos(
      [teto(1, 'Antes no alfabeto', 10000), teto(2, 'Bar', 10000)],
      new Map([
        [1, 10001],
        [2, 10004],
      ]),
    );
    expect(r.map((t) => t.categoriaId)).toEqual([2, 1]);
  });

  test('RN-TET-06: categoria inativa só aparece se houve consumo no mês; ativa sem consumo aparece zerada', () => {
    const tetos = [
      teto(1, 'Inativa parada', 100, false),
      teto(2, 'Inativa usada', 100, false),
      teto(3, 'Ativa', 100),
    ];
    const r = avaliarTetos(tetos, new Map([[2, 50]]));
    expect(r.map((t) => [t.nome, t.consumo])).toEqual([
      ['Inativa usada', 50],
      ['Ativa', 0],
    ]);
  });

  test('RN-TET-05: mais estornos que despesas dá uso zero e mantém o valor negativo', () => {
    expect(avaliarTetos([teto(1, 'Mercado', 10000)], new Map([[1, -500]]))[0]).toMatchObject({
      consumo: -500,
      uso: 0,
      situacao: 'NEUTRO',
    });
  });

  test('propriedade: excedido se e só se o consumo passa do teto, e a lista sai em ordem de uso', () => {
    const valor = fc.integer({ min: 1, max: 99_999_999_999 });
    fc.assert(
      fc.property(
        fc.array(fc.tuple(valor, fc.integer({ min: -1000, max: 99_999_999_999 })), { maxLength: 20 }),
        (pares) => {
          const r = avaliarTetos(
            pares.map(([t], i) => teto(i, `C${i}`, t)),
            new Map(pares.map(([, c], i) => [i, c])),
          );
          expect(r).toHaveLength(pares.length);
          for (const t of r) expect(t.situacao === 'EXCEDIDO').toBe(t.consumo > t.teto);
          const usos = r.map((t) => Math.max(0, t.consumo) / t.teto);
          for (let i = 1; i < usos.length; i += 1)
            expect(usos[i - 1]).toBeGreaterThanOrEqual(usos[i] as number);
        },
      ),
    );
  });
});
