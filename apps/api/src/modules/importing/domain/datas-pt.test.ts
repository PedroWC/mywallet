import { describe, expect, test } from 'bun:test';
import { parseDataPlanilha } from './datas-pt';

describe('parseDataPlanilha (RN-IMP-05)', () => {
  test('HU-25 #4 / RN-IMP-05: texto em português com e sem dia da semana', () => {
    expect(parseDataPlanilha('quinta-feira,6 de março de 2026')).toBe('2026-03-06');
    expect(parseDataPlanilha('6 de marco de 2026')).toBe('2026-03-06');
    expect(parseDataPlanilha('  Sábado, 31 de Outubro de 2026 ')).toBe('2026-10-31');
    expect(parseDataPlanilha('domingo 1 de novembro de 2026')).toBe('2026-11-01');
  });

  test('RN-IMP-05: dd/mm/aaaa e data já lida da célula', () => {
    expect(parseDataPlanilha('06/03/2026')).toBe('2026-03-06');
    expect(parseDataPlanilha('6/3/2026')).toBe('2026-03-06');
    expect(parseDataPlanilha({ data: '2026-03-06' })).toBe('2026-03-06');
  });

  test('RN-IMP-05: data inválida → null', () => {
    for (const v of ['31/02/2026', '#REF!', null, '', 'ontem', '30 de fevereiro de 2026', 46000]) {
      expect(parseDataPlanilha(v)).toBeNull();
    }
    expect(parseDataPlanilha({ data: '2026-02-30' })).toBeNull();
  });
});
