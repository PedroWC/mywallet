import { describe, expect, test } from 'bun:test';
import { planilhaDaFixture, zipSintetico } from '../../../../test/support/importacao';
import { inspecionarZip, LIMITE_DESCOMPACTADO_ZIP, LIMITE_ENTRADAS_ZIP } from './inspecao-zip';

const MB = 1024 * 1024;
const codigo = (b: Uint8Array) => {
  const r = inspecionarZip(b);
  return r.ok ? 'OK' : r.erro.code;
};

describe('inspecionarZip (revisão final #4: zip-bomb)', () => {
  test('limites: 50 MB descompactados e 500 entradas', () => {
    expect(LIMITE_DESCOMPACTADO_ZIP).toBe(50 * MB);
    expect(LIMITE_ENTRADAS_ZIP).toBe(500);
  });

  test('xlsx normal passa', async () => {
    expect(codigo(await planilhaDaFixture())).toBe('OK');
  });

  test('ZIP sintético pequeno passa', () => {
    expect(
      codigo(
        zipSintetico([
          { nome: 'a.xml', conteudo: '<a/>' },
          { nome: 'b.xml', conteudo: '<b/>' },
        ]),
      ),
    ).toBe('OK');
  });

  test('declarando 60 MB descompactados → PLANILHA_MUITO_GRANDE', () => {
    const b = zipSintetico([
      { nome: 'xl/worksheets/sheet1.xml', conteudo: '<x/>', tamanhoDeclarado: 30 * MB },
      { nome: 'xl/worksheets/sheet2.xml', conteudo: '<y/>', tamanhoDeclarado: 30 * MB },
    ]);
    expect(codigo(b)).toBe('PLANILHA_MUITO_GRANDE');
  });

  test('exatamente 50 MB declarados passa', () => {
    expect(codigo(zipSintetico([{ nome: 'a.xml', conteudo: '<a/>', tamanhoDeclarado: 50 * MB }]))).toBe('OK');
  });

  test('600 entradas → PLANILHA_MUITO_GRANDE; 500 passa', () => {
    const muitas = (n: number) => Array.from({ length: n }, (_, i) => ({ nome: `f${i}.xml`, conteudo: 'x' }));
    expect(codigo(zipSintetico(muitas(600)))).toBe('PLANILHA_MUITO_GRANDE');
    expect(codigo(zipSintetico(muitas(500)))).toBe('OK');
  });

  test('ZIP truncado → PLANILHA_INVALIDA', async () => {
    const b = await planilhaDaFixture();
    expect(codigo(b.slice(0, b.length - 10))).toBe('PLANILHA_INVALIDA');
    expect(codigo(b.slice(0, Math.floor(b.length / 2)))).toBe('PLANILHA_INVALIDA');
  });

  test('diretório central apontando para fora do arquivo → PLANILHA_INVALIDA', () => {
    const b = zipSintetico([{ nome: 'a.xml', conteudo: '<a/>' }]);
    new DataView(b.buffer).setUint32(b.length - 6, 0x7fffffff, true);
    expect(codigo(b)).toBe('PLANILHA_INVALIDA');
  });

  test('sem fim de diretório central → PLANILHA_INVALIDA', () => {
    expect(codigo(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]))).toBe('PLANILHA_INVALIDA');
  });
});
