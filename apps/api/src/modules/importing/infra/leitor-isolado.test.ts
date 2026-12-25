import { describe, expect, test } from 'bun:test';
import { planilhaDaFixture, zipMinimo, zipSintetico } from '../../../../test/support/importacao';
import { LeitorExcelJs } from './leitor-exceljs';
import { LeitorIsolado } from './leitor-isolado';

/** `.xlsx` mínimo escrito à mão, com nós a mais na planilha. */
function planilhaCom(extra: string): Uint8Array {
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pacote = 'http://schemas.openxmlformats.org/package/2006/relationships';
  return zipSintetico([
    {
      nome: '_rels/.rels',
      conteudo: `<Relationships xmlns="${pacote}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      nome: 'xl/workbook.xml',
      conteudo: `<workbook ${ns} xmlns:r="${rel}"><sheets><sheet name="Novembro26" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      nome: 'xl/_rels/workbook.xml.rels',
      conteudo: `<Relationships xmlns="${pacote}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    },
    {
      nome: 'xl/worksheets/sheet1.xml',
      conteudo: `<worksheet ${ns}><sheetData><row r="1"><c r="A1"><v>45</v></c></row></sheetData>${extra}</worksheet>`,
    },
  ]);
}

describe('LeitorIsolado (RNF-08)', () => {
  test('devolve o mesmo que o leitor direto', async () => {
    const b = await planilhaDaFixture();
    expect(await new LeitorIsolado().ler(b)).toEqual(await new LeitorExcelJs().ler(b));
  });

  test('os erros de negócio atravessam o processo', async () => {
    const r = await new LeitorIsolado().ler(zipMinimo('notas.txt', 'x'));
    expect(r.ok ? null : [r.erro.code, r.erro.tipo]).toEqual(['PLANILHA_INVALIDA', 'REGRA']);
  });

  test('validação de dados é ignorada: a importação só lê valores', async () => {
    const b = planilhaCom(
      '<dataValidations count="1"><dataValidation type="whole" sqref="A1:Z1048576"><formula1>1</formula1></dataValidation></dataValidations>',
    );
    const r = await new LeitorIsolado().ler(b);
    expect(r).toEqual({
      ok: true,
      valor: { abas: [{ nome: 'Novembro26', linhas: [{ numero: 1, valores: [45] }] }] },
    });
  });

  test('célula mesclada vale só na primeira posição, como no arquivo', async () => {
    const b = planilhaCom('<mergeCells count="1"><mergeCell ref="A1:C1"/></mergeCells>');
    const r = await new LeitorIsolado().ler(b);
    expect(r.ok && r.valor.abas[0]?.linhas).toEqual([{ numero: 1, valores: [45] }]);
  });

  test('leitura que passa do prazo → PLANILHA_MUITO_GRANDE', async () => {
    const r = await new LeitorIsolado({ prazoMs: 1 }).ler(await planilhaDaFixture());
    expect(r.ok ? null : r.erro.code).toBe('PLANILHA_MUITO_GRANDE');
  });

  test('no máximo 2 leituras ao mesmo tempo; sem vaga no prazo → 429', async () => {
    const b = await planilhaDaFixture();
    const leitor = new LeitorIsolado({ esperaMaximaMs: 1 });
    const ocupando = [leitor.ler(b), leitor.ler(b)];
    const r = await leitor.ler(b);
    expect(r.ok ? null : [r.erro.code, r.erro.tipo]).toEqual(['MUITAS_REQUISICOES', 'LIMITE']);
    expect((await Promise.all(ocupando)).every((x) => x.ok)).toBe(true);
  });
});
