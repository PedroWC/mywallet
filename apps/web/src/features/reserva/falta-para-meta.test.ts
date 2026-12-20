import { describe, expect, test } from 'bun:test';
import type { ReservaDto } from '@extrato/shared';
import { faltaParaMeta } from './falta-para-meta';

const reserva = (meta: number | null, aportes: number): ReservaDto => ({
  saldo: 0,
  hoje: '2026-12-20',
  metaVigente: null,
  evolucao: [{ competencia: '2026-12', aportes, retiradas: 0, saldoAcumulado: 0, meta }],
});

describe('faltaParaMeta (T2-O3 F7 CA-19)', () => {
  test('meta 1.000,00 com 350,00 aportados: faltam 650,00', () => {
    expect(faltaParaMeta(reserva(100000, 35000))).toBe(65000);
  });
  test('sem meta, meta atingida ou sem dados: sem botão', () => {
    expect(faltaParaMeta(reserva(null, 0))).toBeNull();
    expect(faltaParaMeta(reserva(100000, 100000))).toBeNull();
    expect(faltaParaMeta(reserva(100000, 120000))).toBeNull();
    expect(faltaParaMeta(undefined)).toBeNull();
  });
});
