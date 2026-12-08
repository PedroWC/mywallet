import { describe, expect, test } from 'bun:test';
import { TokensOpacos } from './tokens-opacos';

describe('TokensOpacos', () => {
  const t = new TokensOpacos();

  test('RNF-03: token claro base64url de 43 caracteres e hash SHA-256 hex', () => {
    const g = t.gerar();
    expect(g.claro).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(g.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(g.hash).toBe(t.hash(g.claro));
  });

  test('hash conhecido (SHA-256 de abc)', () => {
    expect(t.hash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  test('tokens e famílias são únicos', () => {
    expect(t.gerar().claro).not.toBe(t.gerar().claro);
    expect(t.novaFamilia()).not.toBe(t.novaFamilia());
    expect(t.novaFamilia()).toMatch(/^[0-9a-f-]{36}$/);
  });
});
