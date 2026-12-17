import { describe, expect, test } from 'bun:test';
import { validarDatabaseUrl } from './conexao';

describe('validarDatabaseUrl', () => {
  test('aceita postgres:// e postgresql://', () => {
    expect(validarDatabaseUrl('postgres://u:p@db:5432/extrato')).toBe('postgres://u:p@db:5432/extrato');
    expect(validarDatabaseUrl('postgresql://u:p@db/extrato')).toBe('postgresql://u:p@db/extrato');
  });
  test('rejeita outro esquema sem vazar a senha na mensagem', () => {
    expect(() => validarDatabaseUrl('oracle://u:segredo@h:1521/S')).toThrow(/DATABASE_URL inválida/);
    try {
      validarDatabaseUrl('oracle://u:segredo@h:1521/S');
    } catch (e) {
      expect(String((e as Error).message)).not.toContain('segredo');
    }
  });
  test('rejeita URL sem banco', () => {
    expect(() => validarDatabaseUrl('postgres://u:p@h:5432')).toThrow(/DATABASE_URL inválida/);
  });
});
