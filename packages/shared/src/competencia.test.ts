import { describe, expect, test } from 'bun:test';
import { competenciaDaData, formatarCompetenciaCurta } from './competencia';

describe('competenciaDaData', () => {
  test('RN-LAN-03: competência pelo mês em que a fatura fecha', () => {
    const c10 = { tipo: 'CREDITO', diaFechamento: 10 };
    expect(competenciaDaData('2026-12-10', c10, 'FIM_CICLO')).toBe('2026-12');
    expect(competenciaDaData('2026-12-11', c10, 'FIM_CICLO')).toBe('2027-01');
    expect(competenciaDaData('2026-12-31', { tipo: 'PIX', diaFechamento: null }, 'FIM_CICLO')).toBe(
      '2026-12',
    );
    expect(competenciaDaData('2026-02-28', { tipo: 'CREDITO', diaFechamento: 31 }, 'FIM_CICLO')).toBe(
      '2026-02',
    );
  });
  test('RN-LAN-03: competência pelo mês em que o ciclo começa (fecha dia 2: 03/12 a 02/01 é dezembro)', () => {
    const c2 = { tipo: 'CREDITO', diaFechamento: 2 };
    expect(competenciaDaData('2026-12-03', c2, 'INICIO_CICLO')).toBe('2026-12');
    expect(competenciaDaData('2026-12-31', c2, 'INICIO_CICLO')).toBe('2026-12');
    expect(competenciaDaData('2027-01-01', c2, 'INICIO_CICLO')).toBe('2026-12');
    expect(competenciaDaData('2027-01-02', c2, 'INICIO_CICLO')).toBe('2026-12');
    expect(competenciaDaData('2027-01-03', c2, 'INICIO_CICLO')).toBe('2027-01');
  });
  test('RN-LAN-03: ciclo que começa em dezembro e janeiro sem fechamento do mês', () => {
    expect(competenciaDaData('2026-01-02', { tipo: 'CREDITO', diaFechamento: 2 }, 'INICIO_CICLO')).toBe(
      '2025-12',
    );
    // Fechamento 31 = último dia do mês: o ciclo é o mês inteiro, e começa no dia 1.
    expect(competenciaDaData('2026-02-28', { tipo: 'CREDITO', diaFechamento: 31 }, 'INICIO_CICLO')).toBe(
      '2026-02',
    );
    expect(competenciaDaData('2026-03-01', { tipo: 'CREDITO', diaFechamento: 31 }, 'INICIO_CICLO')).toBe(
      '2026-03',
    );
    // Fechamento 30: em fevereiro fecha no 28, e o ciclo seguinte começa em 1º/03 (março); o de 15/02 começou em 31/01 (janeiro).
    expect(competenciaDaData('2026-02-15', { tipo: 'CREDITO', diaFechamento: 30 }, 'INICIO_CICLO')).toBe(
      '2026-01',
    );
    expect(competenciaDaData('2026-03-01', { tipo: 'CREDITO', diaFechamento: 30 }, 'INICIO_CICLO')).toBe(
      '2026-03',
    );
  });
  test('RN-LAN-03: meio que não é crédito, ou sem fechamento, fica no mês da data nas duas convenções', () => {
    for (const conv of ['FIM_CICLO', 'INICIO_CICLO'] as const) {
      expect(competenciaDaData('2026-12-01', { tipo: 'PIX', diaFechamento: null }, conv)).toBe('2026-12');
      expect(competenciaDaData('2026-12-01', { tipo: 'CREDITO', diaFechamento: null }, conv)).toBe('2026-12');
    }
  });
  test('formatarCompetenciaCurta', () => {
    expect(formatarCompetenciaCurta('2027-01')).toBe('01/2027');
  });
});
