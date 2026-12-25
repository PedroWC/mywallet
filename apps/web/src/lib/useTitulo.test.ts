import { describe, expect, test } from 'bun:test';
import { tituloDaRota } from './useTitulo';

describe('tituloDaRota (WCAG 2.4.2)', () => {
  test('escolhe o prefixo mais específico', () => {
    expect(tituloDaRota('/lancamentos/pendentes')).toBe('Pendentes · Extrato');
    expect(tituloDaRota('/lancamentos/abc')).toBe('Lançamentos · Extrato');
    expect(tituloDaRota('/faturas/importar')).toBe('Importar fatura · Extrato');
    expect(tituloDaRota('/mais/reserva')).toBe('Reserva · Extrato');
  });
  test('T2-O5 CA-K02: cada subrota de Configurações tem o seu título de aba', () => {
    expect(tituloDaRota('/mais/configuracoes')).toBe('Configurações · Extrato');
    expect(tituloDaRota('/mais/configuracoes/preferencias')).toBe('Preferências · Extrato');
    expect(tituloDaRota('/mais/configuracoes/meus-dados')).toBe('Meus dados · Extrato');
    expect(tituloDaRota('/mais/configuracoes/senha')).toBe('Senha · Extrato');
    expect(tituloDaRota('/mais/configuracoes/sessoes')).toBe('Sessões · Extrato');
    expect(tituloDaRota('/mais/configuracoes/agentes')).toBe('Acesso para agentes · Extrato');
    expect(tituloDaRota('/mais/configuracoes/importar')).toBe('Importar planilha · Extrato');
  });
  test('cada página da administração e o Veículo têm o seu título de aba', () => {
    expect(tituloDaRota('/mais/admin')).toBe('Administração · Extrato');
    expect(tituloDaRota('/mais/admin/metricas')).toBe('Métricas · Extrato');
    expect(tituloDaRota('/mais/admin/usuarios')).toBe('Usuários · Extrato');
    expect(tituloDaRota('/mais/veiculo')).toBe('Veículo · Extrato');
  });
  test('rota desconhecida cai no nome do app', () => {
    expect(tituloDaRota('/xyz')).toBe('Extrato');
  });
});
