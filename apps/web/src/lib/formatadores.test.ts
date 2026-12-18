import { describe, expect, test } from 'bun:test';
import {
  formatarBRL,
  formatarCompetencia,
  formatarData,
  formatarDataHora,
  formatarMmSs,
  hojeNoFuso,
  nomeDoMes,
} from './formatadores';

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
  test('formatarMmSs', () => {
    expect(formatarMmSs(900)).toBe('15:00');
    expect(formatarMmSs(899)).toBe('14:59');
    expect(formatarMmSs(61)).toBe('01:01');
    expect(formatarMmSs(0)).toBe('00:00');
  });
  test('formatarDataHora usa o fuso de Campo Grande', () => {
    expect(formatarDataHora('2026-12-07T12:12:00Z')).toBe('07/12/2026 08:12');
  });
  test('RN-MES-07: nomeDoMes devolve só o mês, em minúsculas', () => {
    expect(nomeDoMes('2026-12')).toBe('dezembro');
    expect(nomeDoMes('2027-03')).toBe('março');
  });
});

describe('hojeNoFuso (RF-LAN-13)', () => {
  test('usa o dia de America/Campo_Grande, não o UTC', () => {
    // 01:30 UTC de 18/12 ainda é 21:30 de 17/12 em Campo Grande (UTC-4).
    expect(hojeNoFuso(new Date('2026-12-18T01:30:00Z'))).toBe('2026-12-17');
    expect(hojeNoFuso(new Date('2026-12-18T05:00:00Z'))).toBe('2026-12-18');
  });
});
