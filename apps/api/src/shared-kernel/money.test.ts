import { describe, expect, test } from 'bun:test';
import { centavos, deDecimalOracle, paraDecimalOracle, somar } from './money';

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

describe('deDecimalOracle', () => {
  test('valores básicos', () => {
    expect(deDecimalOracle(12.34)).toBe(1234);
    expect(deDecimalOracle(0.1 + 0.2)).toBe(30);
    expect(deDecimalOracle('1234.5')).toBe(123450);
    expect(deDecimalOracle(7)).toBe(700);
  });
  test('arredonda meio-para-cima a 2 casas', () => {
    expect(deDecimalOracle(1.005)).toBe(101);
    expect(deDecimalOracle('1.004')).toBe(100);
    expect(deDecimalOracle('0.995')).toBe(100);
  });
  test('negativos arredondam meio longe do zero (simétrico)', () => {
    expect(deDecimalOracle(-1.005)).toBe(-101);
    expect(deDecimalOracle('-1.004')).toBe(-100);
    expect(deDecimalOracle('-0.05')).toBe(-5);
  });
  test('notação exponencial', () => {
    expect(deDecimalOracle(1e10)).toBe(1e12);
    expect(() => deDecimalOracle(1e21)).toThrow(RangeError);
    expect(deDecimalOracle(1e-7)).toBe(0);
    expect(deDecimalOracle(5e-3)).toBe(1);
    expect(deDecimalOracle('1.5e2')).toBe(15000);
  });
  test('RNF-09: a mensagem do erro não traz o valor', () => {
    // 2 toThrow + 1 por entrada do laço: se alguma não lançar, o teste falha (não passa em silêncio).
    expect.assertions(4);
    expect(() => deDecimalOracle('12345.6789x')).toThrow('Valor decimal inválido.');
    expect(() => deDecimalOracle(1e21)).toThrow('Centavos deve ser inteiro seguro.');
    for (const f of [() => deDecimalOracle('98765.43x'), () => centavos(4321.5)]) {
      try {
        f();
      } catch (e) {
        expect(String((e as Error).message)).not.toMatch(/\d/);
      }
    }
  });

  test('entradas inválidas lançam RangeError', () => {
    expect(() => deDecimalOracle(Number.NaN)).toThrow(RangeError);
    expect(() => deDecimalOracle('abc')).toThrow(RangeError);
    expect(() => deDecimalOracle('')).toThrow(RangeError);
  });
  test('ida e volta para 1.000 inteiros aleatórios', () => {
    for (let i = 0; i < 1000; i++) {
      const c = Math.floor(Math.random() * 2e12) - 1e12;
      expect(deDecimalOracle(paraDecimalOracle(c))).toBe(c);
      expect(deDecimalOracle(Number(paraDecimalOracle(c)))).toBe(c);
    }
  });
});

describe('paraDecimalOracle', () => {
  test('formatação', () => {
    expect(paraDecimalOracle(1234)).toBe('12.34');
    expect(paraDecimalOracle(-5)).toBe('-0.05');
    expect(paraDecimalOracle(0)).toBe('0.00');
    expect(paraDecimalOracle(100)).toBe('1.00');
    expect(paraDecimalOracle(-123456)).toBe('-1234.56');
  });
});
