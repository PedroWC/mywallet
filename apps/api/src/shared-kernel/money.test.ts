import { describe, expect, test } from 'bun:test';
import { centavos, deDecimal, paraDecimal, somar } from './money';

describe('centavos / somar', () => {
  test('centavos aceita inteiros seguros', () => {
    expect(centavos(150)).toBe(150);
    expect(centavos(-5)).toBe(-5);
  });
  test('centavos(1.5) lança RangeError', () => {
    expect(() => centavos(1.5)).toThrow(RangeError);
    expect(() => centavos(Number.NaN)).toThrow(RangeError);
    expect(() => centavos(2 ** 53)).toThrow(RangeError);
  });
  test('somar', () => {
    expect(somar(100, 250, -50)).toBe(300);
    expect(somar()).toBe(0);
  });
});

describe('deDecimal', () => {
  test('valores básicos', () => {
    expect(deDecimal(12.34)).toBe(1234);
    expect(deDecimal(0.1 + 0.2)).toBe(30);
    expect(deDecimal('1234.5')).toBe(123450);
    expect(deDecimal(7)).toBe(700);
  });
  test('arredonda meio-para-cima a 2 casas', () => {
    expect(deDecimal(1.005)).toBe(101);
    expect(deDecimal('1.004')).toBe(100);
    expect(deDecimal('0.995')).toBe(100);
  });
  test('negativos arredondam meio longe do zero (simétrico)', () => {
    expect(deDecimal(-1.005)).toBe(-101);
    expect(deDecimal('-1.004')).toBe(-100);
    expect(deDecimal('-0.05')).toBe(-5);
  });
  test('notação exponencial', () => {
    expect(deDecimal(1e10)).toBe(1e12);
    expect(() => deDecimal(1e21)).toThrow(RangeError);
    expect(deDecimal(1e-7)).toBe(0);
    expect(deDecimal(5e-3)).toBe(1);
    expect(deDecimal('1.5e2')).toBe(15000);
  });
  test('RNF-09: a mensagem do erro não traz o valor', () => {
    // 2 toThrow + 1 por entrada do laço: se alguma não lançar, o teste falha (não passa em silêncio).
    expect.assertions(4);
    expect(() => deDecimal('12345.6789x')).toThrow('Valor decimal inválido.');
    expect(() => deDecimal(1e21)).toThrow('Centavos deve ser inteiro seguro.');
    for (const f of [() => deDecimal('98765.43x'), () => centavos(4321.5)]) {
      try {
        f();
      } catch (e) {
        expect(String((e as Error).message)).not.toMatch(/\d/);
      }
    }
  });

  test('entradas inválidas lançam RangeError', () => {
    expect(() => deDecimal(Number.NaN)).toThrow(RangeError);
    expect(() => deDecimal('abc')).toThrow(RangeError);
    expect(() => deDecimal('')).toThrow(RangeError);
  });
  test('ida e volta para 1.000 inteiros aleatórios', () => {
    for (let i = 0; i < 1000; i++) {
      const c = Math.floor(Math.random() * 2e12) - 1e12;
      expect(deDecimal(paraDecimal(c))).toBe(c);
      expect(deDecimal(Number(paraDecimal(c)))).toBe(c);
    }
  });
});

describe('paraDecimal', () => {
  test('formatação', () => {
    expect(paraDecimal(1234)).toBe('12.34');
    expect(paraDecimal(-5)).toBe('-0.05');
    expect(paraDecimal(0)).toBe('0.00');
    expect(paraDecimal(100)).toBe('1.00');
    expect(paraDecimal(-123456)).toBe('-1234.56');
  });
});
