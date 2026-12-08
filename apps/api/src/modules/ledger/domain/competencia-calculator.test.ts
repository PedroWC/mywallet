import { describe, expect, test } from 'bun:test';
import { CompetenciaCalculator } from './competencia-calculator';

const credito = { tipo: 'CREDITO', diaFechamento: 10 };

describe('CompetenciaCalculator (RN-LAN-03, HU-09 #3)', () => {
  test('compra depois do fechamento vai para o mês seguinte', () => {
    expect(CompetenciaCalculator.calcular('2026-12-12', credito).toString()).toBe('2027-01');
    expect(CompetenciaCalculator.calcular('2026-12-11', credito).toString()).toBe('2027-01');
  });
  test('no dia do fechamento fica no mês (Q-02)', () => {
    expect(CompetenciaCalculator.calcular('2026-12-10', credito).toString()).toBe('2026-12');
  });
  test('Pix usa o mês da data', () => {
    expect(
      CompetenciaCalculator.calcular('2026-12-31', { tipo: 'PIX', diaFechamento: null }).toString(),
    ).toBe('2026-12');
  });
  test('fechamento 31 em fevereiro vale o último dia', () => {
    expect(
      CompetenciaCalculator.calcular('2026-02-28', { tipo: 'CREDITO', diaFechamento: 31 }).toString(),
    ).toBe('2026-02');
  });
});
