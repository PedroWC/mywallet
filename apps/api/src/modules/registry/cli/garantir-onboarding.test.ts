import { describe, expect, test } from 'bun:test';
import { descreverFalha } from './garantir-onboarding';

describe('onboarding:garantir — log de falha sem dados pessoais', () => {
  test('mostra SQLSTATE e constraint do erro do PostgreSQL', () => {
    const e = Object.assign(new Error('duplicate key value violates unique constraint "uq_x"'), {
      code: '23505',
      constraint: 'uq_x',
    });
    expect(descreverFalha(e)).toBe('code=23505 constraint=uq_x');
  });
  test('sem code/constraint não ecoa a mensagem (pode ter nome ou e-mail)', () => {
    expect(descreverFalha(new Error('Fulano <fulano@x.dev>'))).toBe('code=desconhecido');
    expect(descreverFalha('texto')).toBe('code=desconhecido');
  });
});
