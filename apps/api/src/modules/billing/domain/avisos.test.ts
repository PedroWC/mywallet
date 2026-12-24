import { describe, expect, test } from 'bun:test';
import { deveEncerrarAssinatura } from './avisos';

describe('deveEncerrarAssinatura (decisão 14 da T2-O7)', () => {
  const fimEm = new Date('2027-01-10T12:00:00Z');
  const encerra = (criadoEm: string, agora: string) =>
    deveEncerrarAssinatura({ fimEm, criadoEm: new Date(criadoEm), agora: new Date(agora) });

  test('COB CA-08: feita na última hora da carência, tem 2 dias para a primeira cobrança', () => {
    expect(encerra('2027-01-10T11:00:00Z', '2027-01-10T12:01:00Z')).toBe(false);
    expect(encerra('2027-01-10T11:00:00Z', '2027-01-12T10:59:59Z')).toBe(false);
    expect(encerra('2027-01-10T11:00:00Z', '2027-01-12T11:00:00Z')).toBe(true);
  });
  test('COB CA-10: a de meses atrás é encerrada assim que a carência acaba', () => {
    expect(encerra('2026-08-01T00:00:00Z', '2027-01-10T11:59:59Z')).toBe(false);
    expect(encerra('2026-08-01T00:00:00Z', '2027-01-10T12:00:00Z')).toBe(true);
  });
  test('T2-O7 CA-I02: a feita depois do fim é de quem está voltando, e fica', () => {
    expect(encerra('2027-01-11T00:00:00Z', '2027-03-01T00:00:00Z')).toBe(false);
  });
});
