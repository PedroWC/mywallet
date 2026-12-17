import { describe, expect, test } from 'bun:test';
import { tiposDoDriver } from './tipos';

const OID = { int8: 20, numeric: 1700, date: 1082, json: 114, jsonb: 3802, timestamptz: 1184, int4: 23 };
const parser = (oid: number) => tiposDoDriver.getTypeParser(oid);

describe('parsers do driver', () => {
  test('date vira texto YYYY-MM-DD, sem passar por Date/fuso', () => {
    expect(parser(OID.date)('2026-03-31')).toBe('2026-03-31');
  });
  test('numeric continua texto (a conversão para centavos é exata e fica no mapeador)', () => {
    expect(parser(OID.numeric)('1234.50')).toBe('1234.50');
  });
  test('int8 (count, sum de inteiros) vira number quando seguro', () => {
    expect(parser(OID.int8)('42')).toBe(42);
  });
  test('int8 acima do inteiro seguro lança em vez de perder precisão', () => {
    expect(() => parser(OID.int8)('9007199254740993')).toThrow(RangeError);
  });
  test('json e jsonb chegam como texto, para o JSON.parse existente', () => {
    expect(parser(OID.jsonb)('{"a":1}')).toBe('{"a":1}');
    expect(parser(OID.json)('{"a":1}')).toBe('{"a":1}');
  });
  test('timestamptz continua Date (instante UTC)', () => {
    const d = parser(OID.timestamptz)('2026-03-31 12:00:00+00');
    expect(d).toBeInstanceOf(Date);
    expect((d as Date).toISOString()).toBe('2026-03-31T12:00:00.000Z');
  });
});
