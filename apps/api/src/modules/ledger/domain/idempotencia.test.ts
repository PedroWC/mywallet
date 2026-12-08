import { describe, expect, test } from 'bun:test';
import { possivelDuplicidade } from './erros';
import { FORMATO_CHAVE_IDEMPOTENCIA, serializarCanonico } from './idempotencia';
import type { LancamentoVisao } from './lancamento';

describe('idempotência', () => {
  test('serializarCanonico ordena chaves recursivamente', () => {
    expect(serializarCanonico({ b: 1, a: { d: [2, 1], c: null } })).toBe('{"a":{"c":null,"d":[2,1]},"b":1}');
  });
  test('formato da chave', () => {
    expect(FORMATO_CHAVE_IDEMPOTENCIA.test(crypto.randomUUID())).toBe(true);
    expect(FORMATO_CHAVE_IDEMPOTENCIA.test('curta')).toBe(false);
    expect(FORMATO_CHAVE_IDEMPOTENCIA.test('a b c d e f g h')).toBe(false);
  });
});

describe('erros', () => {
  test('possivelDuplicidade formata a data do primeiro', () => {
    const v = { data: '2026-12-07' } as LancamentoVisao;
    const e = possivelDuplicidade([v]);
    expect(e.mensagem).toBe('Já existe um lançamento igual em 07/12/2026. Salvar mesmo assim?');
    expect(e.code).toBe('POSSIVEL_DUPLICIDADE');
    expect(e.detalhes?.duplicados).toEqual([v]);
  });
});
