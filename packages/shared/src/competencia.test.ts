import { describe, expect, test } from 'bun:test';
import { competenciaDaData, formatarCompetenciaCurta } from './competencia';

describe('competenciaDaData', () => {
  test('RN-LAN-03: fechamento', () => {
    const c10 = { tipo: 'CREDITO', diaFechamento: 10 };
    expect(competenciaDaData('2026-12-10', c10)).toBe('2026-12');
    expect(competenciaDaData('2026-12-11', c10)).toBe('2027-01');
    expect(competenciaDaData('2026-12-31', { tipo: 'PIX', diaFechamento: null })).toBe('2026-12');
    expect(competenciaDaData('2026-02-28', { tipo: 'CREDITO', diaFechamento: 31 })).toBe('2026-02');
  });
  test('formatarCompetenciaCurta', () => {
    expect(formatarCompetenciaCurta('2027-01')).toBe('01/2027');
  });
});
