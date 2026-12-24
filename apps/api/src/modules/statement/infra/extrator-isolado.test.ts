import { describe, expect, test } from 'bun:test';
import { gerarPdfSintetico, linhasDeFatura } from '../../../../test/support/pdf-sintetico';
import { ExtratorIsolado } from './extrator-isolado';
import { ExtratorUnpdf } from './extrator-unpdf';

const fatura = linhasDeFatura(['15/12 COMPER 45,90'], '45,90');

describe('ExtratorIsolado (RNF-08, RN-FAT-18)', () => {
  test('devolve o mesmo texto que o extrator direto e preserva os bytes', async () => {
    const pdf = gerarPdfSintetico({ paginas: [fatura], idArquivo: 'fixo' });
    const copia = pdf.slice();
    expect(await new ExtratorIsolado().extrair(pdf)).toEqual(
      await new ExtratorUnpdf().extrair(copia.slice()),
    );
    expect(Buffer.from(pdf).equals(Buffer.from(copia))).toBe(true);
  });

  test('HU-18 #3: a senha e os erros de senha atravessam o processo', async () => {
    const pdf = gerarPdfSintetico({ paginas: [fatura], senha: 'segredo' });
    const ex = new ExtratorIsolado();
    const codigo = async (senha?: string) => {
      const r = await ex.extrair(pdf, senha);
      return r.ok ? 'OK' : r.erro.code;
    };
    expect(await codigo()).toBe('PDF_COM_SENHA');
    expect(await codigo('errada')).toBe('SENHA_PDF_INCORRETA');
    expect(await codigo('segredo')).toBe('OK');
  });

  test('leitura que passa do prazo → PDF_INVALIDO', async () => {
    const r = await new ExtratorIsolado({ prazoMs: 1 }).extrair(gerarPdfSintetico({ paginas: [fatura] }));
    expect(r.ok ? null : r.erro.code).toBe('PDF_INVALIDO');
  });
});
