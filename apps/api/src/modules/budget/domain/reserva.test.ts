import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import { metaDoMes, metaVigenteEm, montarEvolucao, type RegistroMeta } from './reserva';

const c = (t: string): Competencia => {
  const r = Competencia.parse(t);
  if (!r.ok) throw r.erro;
  return r.valor;
};

const REGISTROS: RegistroMeta[] = [
  { competencia: c('2026-03'), valor: 50000, percentual: null },
  { competencia: c('2026-07'), valor: null, percentual: 10 },
  { competencia: c('2026-10'), valor: null, percentual: null },
];

describe('meta da reserva (RF-RES-02, HU-24)', () => {
  test('metaVigenteEm: a de maior competência <= c; os dois nulos = sem meta', () => {
    expect(metaVigenteEm(REGISTROS, c('2026-02'))).toBeNull();
    expect(metaVigenteEm(REGISTROS, c('2026-05'))).toEqual({
      tipo: 'VALOR',
      valor: 50000,
      desde: c('2026-03'),
    });
    expect(metaVigenteEm(REGISTROS, c('2026-08'))).toEqual({
      tipo: 'PERCENTUAL',
      percentual: 10,
      desde: c('2026-07'),
    });
    expect(metaVigenteEm(REGISTROS, c('2026-11'))).toBeNull();
  });

  test('metaDoMes: valor fixo, percentual da receita (centavos inteiros) e sem meta', () => {
    expect(metaDoMes(null, 1000)).toBeNull();
    expect(metaDoMes({ tipo: 'VALOR', valor: 50000, desde: c('2026-03') }, 0)).toBe(50000);
    const pct = { tipo: 'PERCENTUAL', percentual: 10, desde: c('2026-07') } as const;
    expect(metaDoMes(pct, 680250)).toBe(68025);
    expect(metaDoMes(pct, 0)).toBe(0);
  });
});

describe('montarEvolucao (RN-RES-01/02, HU-24)', () => {
  test('acumulado parte do saldo anterior; mês sem movimento fica zerado', () => {
    const r = montarEvolucao({
      periodo: [c('2026-10'), c('2026-11'), c('2026-12')],
      movimentos: [
        { competencia: c('2026-11'), aportes: 5000, retiradas: 0 },
        { competencia: c('2026-12'), aportes: 0, retiradas: 20000 },
      ],
      saldoAntes: 10000,
      registros: [],
      receitas: new Map(),
    });
    expect(r.map((m) => m.saldoAcumulado)).toEqual([10000, 15000, -5000]);
    expect(r[0]).toMatchObject({ aportes: 0, retiradas: 0, meta: null });
  });

  test('meta de cada mês vem do registro vigente e do percentual sobre a receita do mês', () => {
    const r = montarEvolucao({
      periodo: [c('2026-06'), c('2026-07')],
      movimentos: [],
      saldoAntes: 0,
      registros: REGISTROS,
      receitas: new Map([['2026-07', 680250]]),
    });
    expect(r.map((m) => m.meta)).toEqual([50000, 68025]);
  });
});
