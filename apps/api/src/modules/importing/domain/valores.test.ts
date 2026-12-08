import { describe, expect, test } from 'bun:test';
import { centavosDaCelula } from './valores';

describe('centavosDaCelula (RN-IMP-04)', () => {
  test('número vira centavos sem erro de ponto flutuante', () => {
    expect(centavosDaCelula(45.9)).toEqual({ centavos: 4590 });
    expect(centavosDaCelula(0.1 + 0.2)).toEqual({ centavos: 30 });
    expect(centavosDaCelula(-1234.56)).toEqual({ centavos: -123456 });
    expect(centavosDaCelula(1.005)).toEqual({ centavos: 100 });
    expect(centavosDaCelula(7)).toEqual({ centavos: 700 });
  });

  test('texto em formato brasileiro com sinal', () => {
    expect(centavosDaCelula('R$ 1.234,56')).toEqual({ centavos: 123456 });
    expect(centavosDaCelula('-45,90')).toEqual({ centavos: -4590 });
    expect(centavosDaCelula('R$ -1.234,56')).toEqual({ centavos: -123456 });
    expect(centavosDaCelula('-R$ 10,00')).toEqual({ centavos: -1000 });
    expect(centavosDaCelula('R$ 12,5')).toEqual({ centavos: 1250 });
  });

  test('RN-IMP-04: vazio, "R$ -", "-" e zero são ignorados', () => {
    for (const v of ['R$ -', '', '  ', null, 0, '-', 'R$ 0,00', 0.001]) {
      expect(centavosDaCelula(v)).toBe('IGNORAR');
    }
  });

  test('erro de fórmula, texto qualquer e acima do teto são inválidos', () => {
    for (const v of [
      '#REF!',
      'abc',
      '12.5',
      Number.NaN,
      1e15,
      '9.999.999.999.999,99',
      { data: '2026-01-01' },
    ]) {
      expect(centavosDaCelula(v as never)).toBe('INVALIDO');
    }
  });
});
