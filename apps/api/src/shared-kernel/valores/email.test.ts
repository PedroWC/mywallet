import { describe, expect, test } from 'bun:test';
import { EmailAddress } from './email';

describe('EmailAddress', () => {
  test('normaliza com trim e minúsculas', () => {
    const r = EmailAddress.criar('  Ana@Exemplo.COM ');
    expect(r.ok && r.valor.valor).toBe('ana@exemplo.com');
  });
  test('rejeita inválidos', () => {
    for (const t of ['ana@', 'ana', 'a b@c.com', '@c.com', `${'a'.repeat(250)}@b.com`]) {
      const r = EmailAddress.criar(t);
      expect(r.ok).toBe(false);
      expect(!r.ok && r.erro.code).toBe('EMAIL_INVALIDO');
    }
  });
  test('aceita só um endereço simples', () => {
    for (const c of [',', ';', '<', '>', '(', ')', '[', ']', ':', '"', '\\', '\u0000']) {
      expect(EmailAddress.criar(`ana${c}b@exemplo.com`).ok).toBe(false);
      expect(EmailAddress.criar(`ana@exemplo.com${c}b`).ok).toBe(false);
    }
    for (const t of ['ana.b+x_y-z@sub.exemplo.com.br', "o'neil@exemplo.com"]) {
      expect(EmailAddress.criar(t).ok).toBe(true);
    }
  });
});
