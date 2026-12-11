import { describe, expect, test } from 'bun:test';
import { gerarPdfSintetico, linhasDeFatura } from '../../../../test/support/pdf-sintetico';
import { Competencia } from '../../../shared-kernel';
import { ParserGenerico } from '../domain';
import { ExtratorUnpdf } from './extrator-unpdf';

const extrator = new ExtratorUnpdf();
const fatura = linhasDeFatura(['15/12 COMPER 45,90', '20/12 GTA6 03/04 112,47'], '158,37');

async function texto(bytes: Uint8Array, senha?: string): Promise<string> {
  const r = await extrator.extrair(bytes, senha);
  if (!r.ok) throw new Error(r.erro.code);
  return r.valor;
}
async function codigo(bytes: Uint8Array, senha?: string): Promise<string> {
  const r = await extrator.extrair(bytes, senha);
  if (r.ok) throw new Error('esperava falha');
  return r.erro.code;
}

describe('ExtratorUnpdf (HU-18, RN-FAT-18)', () => {
  test('HU-18 #1: extrai o texto em linhas visuais', async () => {
    const linhas = (await texto(gerarPdfSintetico({ paginas: [fatura] }))).split('\n');
    expect(linhas).toContain('15/12 COMPER 45,90');
    expect(linhas).toContain('20/12 GTA6 03/04 112,47');
    expect(linhas).toContain('Total da fatura R$ 158,37');
  });

  test('HU-18 #1: páginas na ordem e acentos preservados', async () => {
    const t = await texto(
      gerarPdfSintetico({ paginas: [['PÁGINA UM', 'FARMÁCIA SÃO JOÃO'], ['PÁGINA DOIS']] }),
    );
    const linhas = t.split('\n');
    expect(linhas).toContain('FARMÁCIA SÃO JOÃO');
    expect(linhas.indexOf('PÁGINA UM')).toBeLessThan(linhas.indexOf('FARMÁCIA SÃO JOÃO'));
    expect(linhas.indexOf('FARMÁCIA SÃO JOÃO')).toBeLessThan(linhas.indexOf('PÁGINA DOIS'));
  });

  test('HU-18 #1: ponta a ponta PDF → texto → ParserGenerico', async () => {
    const t = await texto(gerarPdfSintetico({ paginas: [fatura] }));
    const f = new ParserGenerico().extrair(t, { competencia: Competencia.de(2027, 1) });
    expect(f.totalFatura).toBe(15837);
    expect(f.itens.map((i) => [i.data, i.descricao, i.valor])).toEqual([
      ['2026-12-15', 'COMPER', 4590],
      ['2026-12-20', 'GTA6 03/04', 11247],
    ]);
  });

  test('HU-18 #3: PDF com senha sem senha → PDF_COM_SENHA', async () => {
    expect(await codigo(gerarPdfSintetico({ paginas: [fatura], senha: 'segredo' }))).toBe('PDF_COM_SENHA');
  });

  test('HU-18 #3: senha errada → SENHA_PDF_INCORRETA', async () => {
    const pdf = gerarPdfSintetico({ paginas: [fatura], senha: 'segredo' });
    expect(await codigo(pdf, 'errada')).toBe('SENHA_PDF_INCORRETA');
  });

  test('HU-18 #3: senha correta → texto', async () => {
    const pdf = gerarPdfSintetico({ paginas: [fatura], senha: 'segredo' });
    expect((await texto(pdf, 'segredo')).split('\n')).toContain('15/12 COMPER 45,90');
  });

  test('não altera os bytes recebidos', async () => {
    const pdf = gerarPdfSintetico({ paginas: [fatura], idArquivo: 'fixo' });
    const copia = pdf.slice();
    await texto(pdf);
    expect(Buffer.from(pdf).equals(Buffer.from(copia))).toBe(true);
  });

  test('%PDF-1.4 seguido de lixo → PDF_INVALIDO', async () => {
    expect(await codigo(new TextEncoder().encode('%PDF-1.4\nlixo lixo lixo'))).toBe('PDF_INVALIDO');
  });

  test('sem assinatura %PDF- → PDF_INVALIDO', async () => {
    expect(await codigo(new TextEncoder().encode('PK\u0003\u0004 qualquer'))).toBe('PDF_INVALIDO');
  });

  test('51 páginas → PDF_MUITO_GRANDE', async () => {
    const paginas = Array.from({ length: 51 }, (_, i) => [`pagina ${i + 1}`]);
    expect(await codigo(gerarPdfSintetico({ paginas }))).toBe('PDF_MUITO_GRANDE');
  });

  test('acima de 10 MB → PDF_MUITO_GRANDE', async () => {
    const grande = new Uint8Array(10 * 1024 * 1024 + 1);
    grande.set(new TextEncoder().encode('%PDF-1.4\n'));
    expect(await codigo(grande)).toBe('PDF_MUITO_GRANDE');
  });
});
