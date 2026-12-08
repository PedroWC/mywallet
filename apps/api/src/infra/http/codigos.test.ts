import { describe, expect, test } from 'bun:test';
import { CODIGOS } from '@extrato/shared';

const RAIZ = new URL('../../', import.meta.url).pathname;

/** Codes emitidos pela API: `new ErroDeNegocio('TIPO', 'CODE'` e `montarProblema(c, N, 'CODE'`. */
async function codesUsadosNaApi(): Promise<Set<string>> {
  const padroes = [
    /new ErroDeNegocio\(\s*'[A-Z_]+',\s*'([A-Z_]+)'/g,
    /montarProblema\(\s*c,\s*\w+,\s*'([A-Z_]+)'/g,
  ];
  const codes = new Set<string>();
  for await (const arquivo of new Bun.Glob('**/*.ts').scan(RAIZ)) {
    if (arquivo.endsWith('.test.ts')) continue;
    const texto = await Bun.file(`${RAIZ}${arquivo}`).text();
    for (const re of padroes) for (const m of texto.matchAll(re)) if (m[1]) codes.add(m[1]);
  }
  return codes;
}

describe('CODIGOS de @extrato/shared', () => {
  test('todo code emitido pela API está em CODIGOS', async () => {
    const usados = await codesUsadosNaApi();
    expect(usados.size).toBeGreaterThan(20);
    const conhecidos = new Set<string>(Object.values(CODIGOS));
    expect([...usados].filter((c) => !conhecidos.has(c)).sort()).toEqual([]);
  });

  test('chave e valor coincidem', () => {
    for (const [chave, valor] of Object.entries<string>(CODIGOS)) expect(valor).toBe(chave);
  });
});
