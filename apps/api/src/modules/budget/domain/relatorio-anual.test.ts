import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import { montarRelatorioAnual } from './relatorio-anual';

const c = (m: number) => Competencia.de(2026, m);
const linha = (
  m: number,
  receitas: number,
  despesasVariaveis: number,
  aportes: number,
  retiradasReserva = 0,
) => ({
  competencia: c(m),
  receitas,
  despesasFixas: 0,
  despesasVariaveis,
  estornos: 0,
  aportes,
  retiradasReserva,
});

describe('montarRelatorioAnual (HU-26, RF-REL-01, RN-MES-04)', () => {
  test('linhas só em março e dezembro: 12 meses, demais zerados, saldo e totais', () => {
    const r = montarRelatorioAnual(
      2026,
      [linha(3, 100000, 40000, 10000, 500), linha(12, 50000, 60000, 0)],
      [],
    );
    expect(r.meses).toHaveLength(12);
    expect(r.meses.map((m) => m.competencia.toString())[0]).toBe('2026-01');
    expect(r.meses[0]).toMatchObject({ receitas: 0, despesas: 0, aportes: 0, saldo: 0, metaReserva: null });
    expect(r.meses[2]).toMatchObject({ receitas: 100000, saldo: 50000, retiradasReserva: 500 });
    expect(r.meses[11]?.saldo).toBe(-10000);
    expect(r.totais).toMatchObject({
      receitas: 150000,
      despesas: 100000,
      aportes: 10000,
      retiradasReserva: 500,
      saldo: 40000,
    });
  });

  test('meta VALOR 500,00 desde 2026-06: null de jan a mai, 50000 de jun a dez, total 350000', () => {
    const r = montarRelatorioAnual(2026, [], [{ competencia: c(6), valor: 50000, percentual: null }]);
    expect(r.meses.slice(0, 5).every((m) => m.metaReserva === null)).toBe(true);
    expect(r.meses.slice(5).every((m) => m.metaReserva === 50000)).toBe(true);
    expect(r.totais.metaReserva).toBe(350000);
  });

  test('meta PERCENTUAL sobre as receitas do mês; sem registros, total null', () => {
    const r = montarRelatorioAnual(
      2026,
      [linha(2, 100000, 0, 0)],
      [{ competencia: c(1), valor: null, percentual: 10 }],
    );
    expect(r.meses[1]?.metaReserva).toBe(10000);
    expect(montarRelatorioAnual(2026, [], []).totais.metaReserva).toBeNull();
  });
});
