import { describe, expect, test } from 'bun:test';
import { calcularDisponivel, diasNoMes } from './disponivel';
import { resumoMes } from './testes-mes';

const base = {
  receitas: 650000,
  despesas: 431790,
  aportes: 65000,
  saldo: 153210,
  gastoPorDia: 25400,
  projecao: 787400,
};

describe('disponível do mês (RN-MES-07)', () => {
  test('RN-MES-07: dia 17 de dezembro', () => {
    const d = calcularDisponivel(resumoMes(base), '2026-12-17');
    expect(d).toEqual({
      periodo: 'ATUAL',
      valor: 153210,
      diasRestantes: 15,
      porDia: 10214,
      usoRenda: 76,
      mesDecorrido: 55,
      ritmoAcima: true,
      projecaoAcimaReceita: true,
    });
  });

  test('RN-MES-07: último dia', () => {
    const d = calcularDisponivel(resumoMes(base), '2026-12-31');
    expect(d.diasRestantes).toBe(1);
    expect(d.porDia).toBe(153210);
  });

  test('RN-MES-07: primeiro dia', () => {
    const d = calcularDisponivel(resumoMes(base), '2026-12-01');
    expect(d.diasRestantes).toBe(31);
  });

  test('RN-MES-07: saldo negativo', () => {
    const d = calcularDisponivel(resumoMes({ ...base, saldo: -5000 }), '2026-12-17');
    expect(d.porDia).toBeNull();
    expect(d.ritmoAcima).toBe(true);
  });

  test('RN-MES-07: sem gasto por dia e saldo <= 0, ritmo não está acima', () => {
    const d = calcularDisponivel(resumoMes({ ...base, saldo: -5000, gastoPorDia: 0 }), '2026-12-17');
    expect(d.porDia).toBeNull();
    expect(d.ritmoAcima).toBe(false);
  });

  test('RN-MES-07: receita zero', () => {
    const d = calcularDisponivel(resumoMes({ ...base, receitas: 0 }), '2026-12-17');
    expect(d.usoRenda).toBeNull();
  });

  test('RN-MES-07: mês passado', () => {
    const d = calcularDisponivel(resumoMes({ ...base, periodo: 'PASSADO' }), '2027-01-10');
    expect(d.diasRestantes).toBeNull();
    expect(d.porDia).toBeNull();
    expect(d.mesDecorrido).toBeNull();
    expect(d.ritmoAcima).toBeNull();
  });

  test('RN-MES-07: sem projeção, não passa da receita', () => {
    const d = calcularDisponivel(resumoMes({ ...base, projecao: null }), '2026-12-17');
    expect(d.projecaoAcimaReceita).toBe(false);
  });

  test('diasNoMes', () => {
    expect(diasNoMes('2026-02')).toBe(28);
    expect(diasNoMes('2028-02')).toBe(29);
    expect(diasNoMes('2026-12')).toBe(31);
  });
});
