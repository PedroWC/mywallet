import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rodarIsolado } from './processo-isolado';

let pasta: string;
const programas = {
  eco: 'const c = await lerEntrada(); responder({ dados: c.dados, n: c.bytes.length, primeiro: c.bytes[0] });',
  trava: 'await lerEntrada(); while (true) {}',
  memoria:
    'await lerEntrada(); const g = []; while (true) { g.push(new Uint8Array(8 * 1024 * 1024).fill(1)); await Bun.sleep(5); }',
  tagarela: 'await lerEntrada(); responder("x".repeat(2_000_000));',
  quebra: 'await lerEntrada(); throw new Error("quebrou");',
  ambiente: 'await lerEntrada(); responder(Object.keys(process.env));',
};
const caminho = (p: keyof typeof programas) => join(pasta, `${p}.ts`);

beforeAll(async () => {
  pasta = await mkdtemp(join(tmpdir(), 'isolado-'));
  const alvo = JSON.stringify(join(import.meta.dir, 'filho.ts'));
  for (const [nome, corpo] of Object.entries(programas)) {
    await Bun.write(
      join(pasta, `${nome}.ts`),
      `import { lerEntrada, responder } from ${alvo};\n${corpo}\nexport {};\n`,
    );
  }
});
afterAll(() => rm(pasta, { recursive: true, force: true }));

const bytes = new Uint8Array([7, 8, 9]);

describe('rodarIsolado (RNF-08)', () => {
  test('entrega os dados e os bytes e devolve a resposta', async () => {
    const r = await rodarIsolado(caminho('eco'), { dados: { senha: 'ção' }, bytes });
    expect(r).toEqual({ ok: true, saida: { dados: { senha: 'ção' }, n: 3, primeiro: 7 } });
  });

  test('laço síncrono é encerrado no prazo, sem parar o processo principal', async () => {
    let batidas = 0;
    const relogio = setInterval(() => {
      batidas += 1;
    }, 10);
    const t0 = performance.now();
    const r = await rodarIsolado(caminho('trava'), { bytes }, { prazoMs: 500 });
    clearInterval(relogio);
    expect(r).toEqual({ ok: false, motivo: 'PRAZO' });
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(batidas).toBeGreaterThan(20);
  });

  test('resposta acima do teto é recusada', async () => {
    const r = await rodarIsolado(caminho('tagarela'), { bytes }, { saidaMaxima: 1_000_000 });
    expect(r).toEqual({ ok: false, motivo: 'SAIDA' });
  });

  test.skipIf(process.platform !== 'linux')(
    'passar da memória encerra o processo',
    async () => {
      const r = await rodarIsolado(caminho('memoria'), { bytes }, { memoriaMaximaMb: 200, prazoMs: 20_000 });
      expect(r).toEqual({ ok: false, motivo: 'MEMORIA' });
    },
    30_000,
  );

  test('falha inesperada do programa lança, sem ser confundida com arquivo ruim', async () => {
    await expect(rodarIsolado(caminho('quebra'), { bytes })).rejects.toThrow('leitura isolada');
  });

  test('RNF-09: o processo não recebe os segredos do ambiente', async () => {
    process.env.SEGREDO_DE_TESTE = 'x';
    try {
      const r = await rodarIsolado(caminho('ambiente'), { bytes });
      expect(r.ok && r.saida).not.toContain('SEGREDO_DE_TESTE');
    } finally {
      delete process.env.SEGREDO_DE_TESTE;
    }
  });
});
