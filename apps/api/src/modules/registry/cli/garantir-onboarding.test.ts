import { describe, expect, test } from 'bun:test';
import { descreverFalha } from './garantir-onboarding';

describe('onboarding:garantir — log de falha sem dados pessoais', () => {
  test('mostra code e errorNum do erro do Oracle', () => {
    const e = Object.assign(new Error('ORA-00001: unique constraint (EXTRATO.UQ_X) violated'), {
      code: 'ORA-00001',
      errorNum: 1,
    });
    expect(descreverFalha(e)).toBe('code=ORA-00001 errorNum=1');
  });
  test('sem code/errorNum não ecoa a mensagem (pode ter nome ou e-mail)', () => {
    expect(descreverFalha(new Error('Fulano <fulano@x.dev>'))).toBe('code=desconhecido');
    expect(descreverFalha('texto')).toBe('code=desconhecido');
  });
});
