import { describe, expect, test } from 'bun:test';
import { ErroDeNegocio } from './erros';
import { falha, ok } from './result';

describe('Result', () => {
  test('ok e falha discriminam por ok', () => {
    const a = ok(1);
    const e = new ErroDeNegocio('REGRA', 'X', 'x');
    const b = falha(e);
    expect(a.ok).toBe(true);
    if (a.ok) expect(a.valor).toBe(1);
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.erro).toBe(e);
  });
});
