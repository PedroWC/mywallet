import { describe, expect, test } from 'bun:test';
import { ok, type Result } from '../../../shared-kernel';
import type { ExtratorTextoPdf } from '../domain';
import { ExtratorComFila } from './extrator-com-fila';

/** Extrator falso que só termina quando liberado. */
function extratorControlado() {
  let emAndamento = 0;
  let pico = 0;
  const pendentes: (() => void)[] = [];
  const ex: ExtratorTextoPdf = {
    extrair: async (): Promise<Result<string>> => {
      emAndamento += 1;
      pico = Math.max(pico, emAndamento);
      await new Promise<void>((r) => pendentes.push(r));
      emAndamento -= 1;
      return ok('texto');
    },
  };
  return { ex, liberar: () => pendentes.shift()?.(), pico: () => pico, pendentes: () => pendentes.length };
}

const tique = () => new Promise((r) => setTimeout(r, 5));
const bytes = new Uint8Array([1]);

describe('ExtratorComFila (RNF-08)', () => {
  test('no máximo 2 extrações simultâneas; a terceira espera a vez e termina', async () => {
    const c = extratorControlado();
    const fila = new ExtratorComFila(c.ex, { maxSimultaneas: 2, esperaMaximaMs: 1000 });
    const rs = [fila.extrair(bytes), fila.extrair(bytes), fila.extrair(bytes)];
    await tique();
    expect(c.pendentes()).toBe(2);
    c.liberar();
    await tique();
    expect(c.pendentes()).toBe(2);
    c.liberar();
    c.liberar();
    expect((await Promise.all(rs)).every((r) => r.ok)).toBe(true);
    expect(c.pico()).toBe(2);
  });

  test('a terceira recebe 429 MUITAS_REQUISICOES se a vez não chega no prazo; a vaga não vaza', async () => {
    const c = extratorControlado();
    const fila = new ExtratorComFila(c.ex, { maxSimultaneas: 2, esperaMaximaMs: 20 });
    const a = fila.extrair(bytes);
    const b = fila.extrair(bytes);
    const r = await fila.extrair(bytes);
    expect(!r.ok && [r.erro.code, r.erro.tipo]).toEqual(['MUITAS_REQUISICOES', 'LIMITE']);
    c.liberar();
    c.liberar();
    await Promise.all([a, b]);
    // Depois de liberar, entra direto.
    const d = fila.extrair(bytes);
    await tique();
    expect(c.pendentes()).toBe(1);
    c.liberar();
    expect((await d).ok).toBe(true);
  });
});
