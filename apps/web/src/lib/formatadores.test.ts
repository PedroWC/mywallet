import { describe, expect, test } from 'bun:test';
import { formatarBRL, formatarCompetencia, formatarData } from './formatadores';

describe('formatadores', () => {
  test('formatarBRL usa espaço comum e vírgula decimal', () => {
    expect(formatarBRL(123456)).toBe('R$ 1.234,56');
    expect(formatarBRL(0)).toBe('R$ 0,00');
    expect(formatarBRL(-5)).toBe('-R$ 0,05');
  });
  test('formatarData', () => {
    expect(formatarData('2026-12-07')).toBe('07/12/2026');
  });
  test('formatarCompetencia', () => {
    expect(formatarCompetencia('2026-12')).toBe('Dezembro 2026');
    expect(formatarCompetencia('2026-01')).toBe('Janeiro 2026');
  });
});
