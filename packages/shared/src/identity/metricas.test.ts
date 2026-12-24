import { describe, expect, test } from 'bun:test';
import { percentual } from './metricas';

describe('percentual (T2-O8, RN-MET-02)', () => {
  test('T2-O8 CA-M02: denominador zero não tem percentual, nunca 0%', () => {
    expect(percentual({ total: 0, de: 0 })).toBeNull();
    expect(percentual({ total: 0, de: 4 })).toBe(0);
  });

  test('arredonda para o inteiro mais próximo', () => {
    expect(percentual({ total: 3, de: 8 })).toBe(38);
    expect(percentual({ total: 1, de: 3 })).toBe(33);
    expect(percentual({ total: 5, de: 5 })).toBe(100);
  });
});
