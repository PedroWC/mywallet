import { describe, expect, test } from 'bun:test';
import { LIMITE_LINHAS_PLANILHA } from '@extrato/shared';
import { zipMinimo, zipSintetico } from '../../../../test/support/importacao';
import { gerarPlanilhaSintetica } from '../../../../test/support/planilha-sintetica';
import { interpretarPlanilha } from '../domain';
import { LeitorExcelJs } from './leitor-exceljs';

const leitor = new LeitorExcelJs();

async function ler(abas: { nome: string; linhas: unknown[][] }[]) {
  const r = await leitor.ler(await gerarPlanilhaSintetica(abas));
  if (!r.ok) throw new Error(r.erro.code);
  return r.valor;
}

describe('LeitorExcelJs (RF-IMP, Review Focus 3)', () => {
  test('spike: gera e lê de volta uma planilha de 1 aba no Bun', async () => {
    const p = await ler([
      {
        nome: 'Novembro26',
        linhas: [
          ['Data', 'Valor'],
          ['06/11/2026', 45.9],
        ],
      },
    ]);
    expect(p.abas).toEqual([
      {
        nome: 'Novembro26',
        linhas: [
          { numero: 1, valores: ['Data', 'Valor'] },
          { numero: 2, valores: ['06/11/2026', 45.9] },
        ],
      },
    ]);
  });

  test('Date vira { data } pelos getters UTC, sem deslocar o dia', async () => {
    const p = await ler([
      { nome: 'A', linhas: [[new Date(Date.UTC(2026, 2, 6)), new Date(Date.UTC(2026, 11, 31, 23, 59))]] },
    ]);
    expect(p.abas[0]?.linhas[0]?.valores).toEqual([{ data: '2026-03-06' }, { data: '2026-12-31' }]);
  });

  test('fórmula vira o resultado; erro de fórmula vira texto do erro; rich text e hyperlink viram texto', async () => {
    const p = await ler([
      {
        nome: 'A',
        linhas: [
          [
            { formula: 'B9/0', result: { error: '#REF!' } },
            { formula: '1+2', result: 3 },
            { richText: [{ text: 'Mer' }, { text: 'cado' }] },
            { text: 'Loja', hyperlink: 'https://exemplo.invalid' },
            null,
            true,
          ],
        ],
      },
    ]);
    expect(p.abas[0]?.linhas[0]?.valores).toEqual(['#REF!', 3, 'Mercado', 'Loja', null, 'true']);
  });

  test('linhas vazias são puladas e colunas vazias viram null', async () => {
    const p = await ler([{ nome: 'A', linhas: [['x'], [], [null, null, 'z']] }]);
    expect(p.abas[0]?.linhas).toEqual([
      { numero: 1, valores: ['x'] },
      { numero: 3, valores: [null, null, 'z'] },
    ]);
  });

  test('ZIP válido que não é planilha → PLANILHA_INVALIDA (Review Focus 4)', async () => {
    const r = await leitor.ler(zipMinimo('notas.txt', 'qualquer coisa'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.code).toBe('PLANILHA_INVALIDA');
  });

  test('revisão final #4: zip-bomb (60 MB declarados) é recusado antes de descompactar', async () => {
    const r = await leitor.ler(
      zipSintetico([{ nome: 'xl/workbook.xml', conteudo: '<w/>', tamanhoDeclarado: 60 * 1024 * 1024 }]),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.code).toBe('PLANILHA_MUITO_GRANDE');
  });

  test('bytes que não são zip → PLANILHA_INVALIDA', async () => {
    const r = await leitor.ler(new TextEncoder().encode('não é zip'));
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.erro).toMatchObject({
        tipo: 'REGRA',
        code: 'PLANILHA_INVALIDA',
        mensagem: 'Envie um arquivo .xlsx válido.',
      });
  });

  test('aba com 5.001 linhas → PLANILHA_MUITO_GRANDE', async () => {
    const linhas = Array.from({ length: 5001 }, (_, i) => [i + 1]);
    const r = await leitor.ler(await gerarPlanilhaSintetica([{ nome: 'Novembro26', linhas }]));
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.erro).toMatchObject({
        tipo: 'MUITO_GRANDE',
        code: 'PLANILHA_MUITO_GRANDE',
        mensagem:
          'A planilha pode ter no máximo 5 MB, 5.000 linhas por aba e 20.000 linhas no total, e o conteúdo descompactado não pode ser grande demais.',
      });
  });

  test('revisão final #7: mais de 20.000 linhas no arquivo inteiro → PLANILHA_MUITO_GRANDE', async () => {
    expect(LIMITE_LINHAS_PLANILHA).toBe(20_000);
    const aba = (nome: string, n: number) => ({ nome, linhas: Array.from({ length: n }, (_, i) => [i + 1]) });
    const r = await leitor.ler(
      await gerarPlanilhaSintetica([
        aba('A', 5000),
        aba('B', 5000),
        aba('C', 5000),
        aba('D', 5000),
        aba('E', 1),
      ]),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.code).toBe('PLANILHA_MUITO_GRANDE');
    const limite = await leitor.ler(
      await gerarPlanilhaSintetica([aba('A', 5000), aba('B', 5000), aba('C', 5000), aba('D', 5000)]),
    );
    expect(limite.ok).toBe(true);
  }, 30_000);

  test('aba com exatamente 5.000 linhas é aceita', async () => {
    const linhas = Array.from({ length: 5000 }, (_, i) => [i + 1]);
    const r = await leitor.ler(await gerarPlanilhaSintetica([{ nome: 'Novembro26', linhas }]));
    expect(r.ok).toBe(true);
  });

  test('mais de 60 abas → PLANILHA_MUITO_GRANDE', async () => {
    const abas = Array.from({ length: 61 }, (_, i) => ({ nome: `Aba${i}`, linhas: [['x']] }));
    const r = await leitor.ler(await gerarPlanilhaSintetica(abas));
    expect(r.ok ? null : r.erro.code).toBe('PLANILHA_MUITO_GRANDE');
  });

  test('ponta a ponta: planilha sem aba mensal → PLANILHA_SEM_ABAS', async () => {
    const p = await ler([
      { nome: 'Resumo', linhas: [['Data', 'Estabelecimento', 'Valor', 'Proprietario']] },
      { nome: 'PARAMETROS', linhas: [['x']] },
    ]);
    const r = interpretarPlanilha(p, { categorias: [], palavras: { receita: [], estorno: [] } });
    expect(r.ok ? null : r.erro.code).toBe('PLANILHA_SEM_ABAS');
  });

  test('ponta a ponta: Date e #REF! lidos do xlsx chegam à interpretação', async () => {
    const p = await ler([
      {
        nome: 'Março 2026',
        linhas: [
          ['Data', 'Estabelecimento', 'Valor', 'Proprietario'],
          [new Date(Date.UTC(2026, 2, 6)), 'Mercado', 45.9, 'Nubank'],
          [{ formula: 'Z1/0', result: { error: '#REF!' } }, 'Farmácia', 10, 'Nubank'],
        ],
      },
    ]);
    const r = interpretarPlanilha(p, { categorias: [], palavras: { receita: [], estorno: [] } });
    if (!r.ok) throw new Error(r.erro.code);
    expect(r.valor.linhas.map((x) => [x.data, x.valor])).toEqual([['2026-03-06', 4590]]);
    expect(r.valor.problemas).toEqual([{ aba: 'Março 2026', linha: 3, motivo: 'DATA_INVALIDA' }]);
  });
});
