import { describe, expect, test } from 'bun:test';
import { competenciaDaAba } from './abas';

describe('competenciaDaAba (RN-IMP-01)', () => {
  test('RN-IMP-01: aba mensal com ano de 2 ou 4 dígitos vira competência', () => {
    expect(competenciaDaAba('Novembro26')?.toString()).toBe('2026-11');
    expect(competenciaDaAba('Março 2025')?.toString()).toBe('2025-03');
    expect(competenciaDaAba(' marco25 ')?.toString()).toBe('2025-03');
    expect(competenciaDaAba('DEZEMBRO2024')?.toString()).toBe('2024-12');
  });

  test('RN-IMP-01: abas de resumo e parâmetros são ignoradas', () => {
    for (const nome of ['Resumo', 'PARAMETROS', 'BALANCO_ANUAL', 'Novembro', '26', 'Novembro123', 'Plan1']) {
      expect(competenciaDaAba(nome)).toBeNull();
    }
  });

  test('ano fora da faixa de competência → null', () => {
    expect(competenciaDaAba('Janeiro1999')).toBeNull();
  });
});
