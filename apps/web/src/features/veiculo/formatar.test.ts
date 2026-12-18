import { describe, expect, test } from 'bun:test';
import { formatarConsumo, formatarKm, formatarLitros, formatarMilesimos } from './formatar';

describe('formatação do veículo (RN-VEI-05)', () => {
  test('consumo em centésimos de km/l', () => {
    expect(formatarConsumo(1250)).toBe('12,50');
    expect(formatarConsumo(1222)).toBe('12,22');
    expect(formatarConsumo(905)).toBe('9,05');
  });
  test('litros, preço e km', () => {
    expect(formatarLitros(40388)).toBe('40,388');
    expect(formatarLitros(500)).toBe('0,500');
    expect(formatarMilesimos(6190)).toBe('R$ 6,190');
    expect(formatarMilesimos(495)).toBe('R$ 0,495');
    expect(formatarKm(45300)).toBe('45.300');
  });
});
