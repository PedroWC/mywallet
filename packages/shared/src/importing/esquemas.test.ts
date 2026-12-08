import { describe, expect, test } from 'bun:test';
import { mapeamentoPlanilhaSchema, PALAVRAS_ESTORNO_PADRAO, PALAVRAS_RECEITA_PADRAO } from './esquemas';

describe('mapeamentoPlanilhaSchema (RF-IMP)', () => {
  test('vazio traz as listas padrão', () => {
    const r = mapeamentoPlanilhaSchema.parse({});
    expect(r.proprietarios).toEqual([]);
    expect(r.palavrasReceita).toEqual([...PALAVRAS_RECEITA_PADRAO]);
    expect(r.palavrasEstorno).toEqual([...PALAVRAS_ESTORNO_PADRAO]);
  });
});
