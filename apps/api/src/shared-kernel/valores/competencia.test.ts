import { describe, expect, test } from 'bun:test';
import { Competencia } from './competencia';

describe('Competencia', () => {
  test('próxima, anterior e adicionarMeses cruzam o ano', () => {
    expect(Competencia.de(2026, 12).proxima().toString()).toBe('2027-01');
    expect(Competencia.de(2027, 1).anterior().toString()).toBe('2026-12');
    expect(Competencia.de(2026, 11).adicionarMeses(14).toString()).toBe('2028-01');
    expect(Competencia.de(2026, 11).adicionarMeses(-11).toString()).toBe('2025-12');
  });
  test('parse', () => {
    expect(Competencia.parse('2026-13').ok).toBe(false);
    expect(Competencia.parse('2026-1').ok).toBe(false);
    const r = Competencia.parse('2026-11');
    expect(r.ok && r.valor.toString()).toBe('2026-11');
    const e = Competencia.parse('x');
    expect(!e.ok && e.erro.code).toBe('COMPETENCIA_INVALIDA');
  });
  test('daData', () => {
    expect(Competencia.daData('2026-03-31').toString()).toBe('2026-03');
    expect(() => Competencia.daData('2026-02-30')).toThrow(RangeError);
  });
  test('de lança fora do intervalo', () => {
    expect(() => Competencia.de(2026, 0)).toThrow(RangeError);
    expect(() => Competencia.de(2026, 13)).toThrow(RangeError);
    expect(() => Competencia.de(1999, 1)).toThrow(RangeError);
    expect(() => Competencia.de(2101, 1)).toThrow(RangeError);
  });
  test('dias do mês', () => {
    const c = Competencia.de(2028, 2);
    expect(c.ultimoDia()).toBe('2028-02-29');
    expect(c.primeiroDia()).toBe('2028-02-01');
    expect(c.diasNoMes()).toBe(29);
  });
  test('equals e compare', () => {
    expect(Competencia.de(2026, 1).equals(Competencia.de(2026, 1))).toBe(true);
    expect(Competencia.de(2026, 1).compare(Competencia.de(2026, 2))).toBe(-1);
    expect(Competencia.de(2027, 1).compare(Competencia.de(2026, 2))).toBe(1);
    expect(Competencia.de(2026, 2).compare(Competencia.de(2026, 2))).toBe(0);
  });
});
