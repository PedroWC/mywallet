import { describe, expect, test } from 'bun:test';
import type { LancamentoDto } from '@extrato/shared';
import * as fc from 'fast-check';
import { agruparPorDia, liquidoDe, rotuloDoDia } from './por-dia';

const l = (id: number, data: string, tipo: LancamentoDto['tipo'], valor: number) =>
  ({ id, data, tipo, valor }) as LancamentoDto;

describe('lançamentos por dia (T2-O5 UX-08)', () => {
  test('T2-O5 CA-D01: o total do dia segue a regra do total do filtro (saídas − entradas)', () => {
    const itens = [
      l(1, '2026-12-07', 'DESPESA', 4590),
      l(2, '2026-12-07', 'ESTORNO', 1000),
      l(3, '2026-12-07', 'RECEITA', 500),
      l(4, '2026-12-07', 'APORTE_RESERVA', 200),
      l(5, '2026-12-06', 'DESPESA', 1),
    ];
    const dias = agruparPorDia(itens);
    expect(dias.map((d) => [d.data, d.liquido])).toEqual([
      ['2026-12-07', 4590 - 1000 - 500 + 200],
      ['2026-12-06', 1],
    ]);
  });

  test('T2-O5 CA-D01: a soma dos totais dos dias é o total do período (propriedade, centavos exatos)', () => {
    const tipo = fc.constantFrom<LancamentoDto['tipo']>('DESPESA', 'RECEITA', 'ESTORNO', 'APORTE_RESERVA');
    const item = fc.record({
      data: fc.integer({ min: 1, max: 28 }).map((d) => `2026-12-${String(d).padStart(2, '0')}`),
      tipo,
      valor: fc.integer({ min: 1, max: 10_000_000 }),
    });
    fc.assert(
      fc.property(fc.array(item, { maxLength: 60 }), (itens) => {
        const dtos = itens.map((x, i) => l(i, x.data, x.tipo, x.valor));
        const dias = agruparPorDia(dtos);
        expect(dias.reduce((s, d) => s + d.liquido, 0)).toBe(liquidoDe(dtos));
        expect(dias.reduce((s, d) => s + d.itens.length, 0)).toBe(dtos.length);
      }),
    );
  });

  test('o rótulo do dia traz o dia da semana em português', () => {
    expect(rotuloDoDia('2026-12-07')).toBe('segunda-feira, 07/12');
  });
});
