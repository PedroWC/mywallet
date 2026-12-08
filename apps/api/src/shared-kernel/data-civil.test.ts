import { describe, expect, test } from 'bun:test';
import { adicionarDias, diasEntre, ehDataCivil, ultimoDiaDoMes } from './data-civil';

describe('DataCivil', () => {
  test('ehDataCivil valida calendário real', () => {
    expect(ehDataCivil('2026-02-29')).toBe(false);
    expect(ehDataCivil('2028-02-29')).toBe(true);
    expect(ehDataCivil('2026-13-01')).toBe(false);
    expect(ehDataCivil('2026-1-01')).toBe(false);
    expect(ehDataCivil('abc')).toBe(false);
    expect(ehDataCivil('2026-04-31')).toBe(false);
  });
  test('diasEntre', () => {
    expect(diasEntre('2026-12-30', '2027-01-02')).toBe(3);
    expect(diasEntre('2027-01-02', '2026-12-30')).toBe(-3);
    expect(diasEntre('2026-03-01', '2026-03-01')).toBe(0);
  });
  test('adicionarDias', () => {
    expect(adicionarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(adicionarDias('2028-03-01', -1)).toBe('2028-02-29');
  });
  test('ultimoDiaDoMes', () => {
    expect(ultimoDiaDoMes(2028, 2)).toBe(29);
    expect(ultimoDiaDoMes(2026, 2)).toBe(28);
    expect(ultimoDiaDoMes(2026, 12)).toBe(31);
    expect(ultimoDiaDoMes(2026, 4)).toBe(30);
  });
});
