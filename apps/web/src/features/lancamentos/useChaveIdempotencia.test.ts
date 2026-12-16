import { afterEach, describe, expect, test } from 'bun:test';
import { novoUuid } from './useChaveIdempotencia';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('novoUuid (RNF-21)', () => {
  const original = crypto.randomUUID;
  afterEach(() => {
    Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true });
  });

  test('em contexto inseguro (sem randomUUID, como HTTP no celular) ainda gera um UUID v4 válido', () => {
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    const a = novoUuid();
    expect(a).toMatch(UUID_V4);
    expect(novoUuid()).not.toBe(a);
  });

  test('com randomUUID disponível usa o nativo', () => {
    expect(novoUuid()).toMatch(UUID_V4);
  });
});
