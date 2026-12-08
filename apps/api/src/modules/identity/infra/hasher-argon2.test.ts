import { describe, expect, test } from 'bun:test';
import { HasherArgon2 } from './hasher-argon2';

describe('HasherArgon2', () => {
  const hasher = new HasherArgon2();

  test('RNF-01: gera argon2id com os parâmetros da spec e verifica', async () => {
    const hash = await hasher.gerar('senha-correta');
    expect(hash.startsWith('$argon2id$v=19$m=19456,t=2,p=1$')).toBe(true);
    expect(await hasher.verificar('senha-correta', hash)).toBe(true);
    expect(await hasher.verificar('outra-senha', hash)).toBe(false);
  });

  test('hash malformado devolve false sem lançar', async () => {
    expect(await hasher.verificar('x', 'lixo')).toBe(false);
    expect(await hasher.verificar('x', '$argon2id$v=19$m=19456,t=2,p=1$abc')).toBe(false);
    expect(await hasher.verificar('x', '')).toBe(false);
  });
});
