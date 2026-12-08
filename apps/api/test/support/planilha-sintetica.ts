import ExcelJS from 'exceljs';

/**
 * Gera um `.xlsx` em memória com dados inventados (nunca a planilha real no repositório).
 * Cada célula aceita string, number, Date, `{ formula, result }` ou null.
 */
export async function gerarPlanilhaSintetica(
  abas: { nome: string; linhas: unknown[][] }[],
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  for (const aba of abas) {
    const ws = wb.addWorksheet(aba.nome);
    for (const linha of aba.linhas) ws.addRow(linha as ExcelJS.CellValue[]);
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}
