import { describe, expect, test } from 'bun:test';
import { Competencia } from './competencia';
import { DiaDoMes } from './dia-do-mes';

describe('DiaDoMes', () => {
  test('limita ao último dia do mês (RN-REC-02)', () => {
    const d = DiaDoMes.de(31);
    if (!d.ok) throw new Error('esperado ok');
    expect(d.valor.naCompetencia(Competencia.de(2026, 4))).toBe('2026-04-30');
    expect(d.valor.naCompetencia(Competencia.de(2028, 2))).toBe('2028-02-29');
    expect(d.valor.naCompetencia(Competencia.de(2026, 1))).toBe('2026-01-31');
  });
  test('rejeita inválidos', () => {
    for (const n of [0, 32, 1.5, Number.NaN]) {
      const r = DiaDoMes.de(n);
      expect(r.ok).toBe(false);
      expect(!r.ok && r.erro.code).toBe('DIA_DO_MES_INVALIDO');
    }
  });
});
