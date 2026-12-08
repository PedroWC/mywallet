import { describe, expect, test } from 'bun:test';
import { validarNome } from './nome';

describe('validarNome', () => {
  test('apara espaços', () => {
    const r = validarNome('  Ana  ');
    expect(r.ok && r.valor).toBe('Ana');
  });
  test.each(['', 'a'.repeat(81)])('rejeita %p', (n) => {
    const r = validarNome(n);
    expect(!r.ok && r.erro.code).toBe('NOME_INVALIDO');
    expect(!r.ok && r.erro.detalhes).toEqual({
      erros: [{ campo: 'nome', mensagem: 'O nome precisa ter de 1 a 80 caracteres.' }],
    });
  });
});
