import { describe, expect, test } from 'bun:test';
import { validarSenha } from './senha';

describe('validarSenha', () => {
  test('9 caracteres falha com SENHA_FRACA', () => {
    const r = validarSenha('123456789');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erro.code).toBe('SENHA_FRACA');
      expect(r.erro.tipo).toBe('VALIDACAO');
      expect(r.erro.mensagem).toBe('A senha precisa ter ao menos 10 caracteres.');
    }
  });
  test('10 caracteres passa', () => {
    expect(validarSenha('1234567890').ok).toBe(true);
  });
  test('128 passa e 129 falha', () => {
    expect(validarSenha('a'.repeat(128)).ok).toBe(true);
    const r = validarSenha('a'.repeat(129));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.mensagem).toBe('A senha pode ter no máximo 128 caracteres.');
  });
});
