import { describe, expect, test } from 'bun:test';
import { FUSO_PADRAO, relogioDoSistema, relogioFixo } from './relogio';

describe('Relógio', () => {
  test('fuso padrão', () => {
    expect(FUSO_PADRAO).toBe('America/Campo_Grande');
  });
  test('relogioFixo respeita UTC-4', () => {
    expect(relogioFixo('2026-12-08T03:30:00Z').hoje()).toBe('2026-12-07');
    expect(relogioFixo('2026-12-08T04:30:00Z').hoje()).toBe('2026-12-08');
  });
  test('relogioFixo.agora devolve o instante fixo', () => {
    expect(relogioFixo('2026-12-08T03:30:00Z').agora().toISOString()).toBe('2026-12-08T03:30:00.000Z');
  });
  test('fuso explícito', () => {
    expect(relogioFixo('2026-12-08T03:30:00Z', 'UTC').hoje()).toBe('2026-12-08');
  });
  test('relogioDoSistema devolve data civil válida', () => {
    expect(relogioDoSistema().hoje()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
