import { describe, expect, test } from 'bun:test';
import { diasDoCalendario, limiteDiario } from './calendario';
import { resumoMes } from './testes-mes';

describe('calendário do mês (RN-MES-08)', () => {
  test('RN-MES-08: limiteDiario', () => {
    expect(limiteDiario(resumoMes({ receitas: 650000, aportes: 65000, fixos: 185000 }))).toBe(12903);
    expect(limiteDiario(resumoMes({ receitas: 0 }))).toBeNull();
    expect(limiteDiario(resumoMes({ receitas: 100000, fixos: 200000 }))).toBe(0);
  });

  test('RN-MES-08: situação dos dias no mês atual', () => {
    const r = resumoMes({
      receitas: 650000,
      aportes: 65000,
      fixos: 185000,
      gastoDiario: [
        { dia: 2, total: 20000 },
        { dia: 3, total: 5000 },
        { dia: 4, total: -1000 },
      ],
    });
    const dias = diasDoCalendario(r, '2026-12-17');
    expect(dias).toHaveLength(31);
    const s = (d: number) => dias[d - 1]?.situacao;
    expect(s(2)).toBe('acima');
    expect(s(3)).toBe('dentro');
    expect(s(4)).toBe('sem-gasto');
    expect(s(5)).toBe('sem-gasto');
    expect(s(17)).toBe('sem-gasto');
    expect(s(18)).toBe('futuro');
    expect(dias[1]?.total).toBe(20000);
  });

  test('RN-MES-08: sem receita, dia com gasto é neutro', () => {
    const r = resumoMes({ receitas: 0, gastoDiario: [{ dia: 2, total: 5000 }] });
    expect(diasDoCalendario(r, '2026-12-17')[1]?.situacao).toBe('gasto');
  });

  test('RN-MES-08: limite 0 com gasto no dia é acima', () => {
    const r = resumoMes({ receitas: 100000, fixos: 200000, gastoDiario: [{ dia: 2, total: 100 }] });
    expect(limiteDiario(r)).toBe(0);
    expect(diasDoCalendario(r, '2026-12-17')[1]?.situacao).toBe('acima');
  });

  test('RN-MES-08: mês futuro', () => {
    const dias = diasDoCalendario(resumoMes({ periodo: 'FUTURO' }), '2026-12-17');
    expect(dias.every((d) => d.situacao === 'futuro')).toBe(true);
  });

  test('RN-MES-08: mês passado', () => {
    const dias = diasDoCalendario(resumoMes({ periodo: 'PASSADO' }), '2027-01-10');
    expect(dias.some((d) => d.situacao === 'futuro')).toBe(false);
  });
});
