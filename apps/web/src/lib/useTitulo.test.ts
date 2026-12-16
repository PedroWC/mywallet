import { describe, expect, test } from 'bun:test';
import { tituloDaRota } from './useTitulo';

describe('tituloDaRota (WCAG 2.4.2)', () => {
  test('escolhe o prefixo mais específico', () => {
    expect(tituloDaRota('/lancamentos/pendentes')).toBe('Pendentes · Extrato');
    expect(tituloDaRota('/lancamentos/abc')).toBe('Lançamentos · Extrato');
    expect(tituloDaRota('/faturas/importar')).toBe('Importar fatura · Extrato');
    expect(tituloDaRota('/mais/reserva')).toBe('Reserva · Extrato');
  });
  test('rota desconhecida cai no nome do app', () => {
    expect(tituloDaRota('/xyz')).toBe('Extrato');
  });
});
