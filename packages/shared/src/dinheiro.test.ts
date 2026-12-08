import { describe, expect, test } from 'bun:test';
import {
  aplicarTeclaValor,
  bufferDeCentavos,
  exibirBuffer,
  formatarBRL,
  parseValorBRL,
  valorDoBuffer,
} from './dinheiro';

describe('parseValorBRL', () => {
  test('aceita formatos válidos', () => {
    expect(parseValorBRL('1.234,56')).toBe(123456);
    expect(parseValorBRL('R$ 12,5')).toBe(1250);
    expect(parseValorBRL('7')).toBe(700);
    expect(parseValorBRL('  0,99 ')).toBe(99);
    expect(parseValorBRL('999.999.999.999,99')).toBe(99_999_999_999_999);
  });
  test('rejeita inválidos e acima do teto', () => {
    expect(parseValorBRL('12,345')).toBeNull();
    expect(parseValorBRL('abc')).toBeNull();
    expect(parseValorBRL('')).toBeNull();
    expect(parseValorBRL('R$')).toBeNull();
    expect(parseValorBRL('1,2,3')).toBeNull();
    expect(parseValorBRL('12a')).toBeNull();
    expect(parseValorBRL('1.000.000.000.000,00')).toBeNull();
  });
});

describe('formatarBRL', () => {
  test('formata', () => {
    expect(formatarBRL(123456)).toBe('R$ 1.234,56');
    expect(formatarBRL(0)).toBe('R$ 0,00');
    expect(formatarBRL(-5)).toBe('-R$ 0,05');
  });
});

describe('teclado de valor (HU de lançamento rápido)', () => {
  test('aplicarTeclaValor', () => {
    const casos: [string, Parameters<typeof aplicarTeclaValor>[1], string][] = [
      ['', '4', '4'],
      ['4', '5', '45'],
      ['45', ',', '45,'],
      ['45,', '9', '45,9'],
      ['45,9', '0', '45,90'],
      ['45,90', '1', '45,90'],
      ['45,9', ',', '45,9'],
      ['', ',', '0,'],
      ['0', '5', '5'],
      ['45,90', '⌫', '45,9'],
      ['', '⌫', ''],
      ['999999999999', '9', '999999999999'],
    ];
    for (const [buf, tecla, esperado] of casos) {
      expect(aplicarTeclaValor(buf, tecla)).toBe(esperado);
    }
  });
  test('valorDoBuffer', () => {
    expect(valorDoBuffer('45,9')).toBe(4590);
    expect(valorDoBuffer('45,')).toBe(4500);
    expect(valorDoBuffer('')).toBeNull();
    expect(valorDoBuffer('0')).toBe(0);
  });
  test('exibirBuffer e bufferDeCentavos', () => {
    expect(exibirBuffer('1234,5')).toBe('R$ 1.234,5');
    expect(exibirBuffer('')).toBe('R$ 0,00');
    expect(bufferDeCentavos(4590)).toBe('45,90');
    expect(bufferDeCentavos(500)).toBe('5,00');
  });
});
