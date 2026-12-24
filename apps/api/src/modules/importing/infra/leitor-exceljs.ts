import { LIMITE_LINHAS_PLANILHA, TAMANHO_MAXIMO_PLANILHA } from '@extrato/shared';
import ExcelJS from 'exceljs';
import { falha, ok, type Result } from '../../../shared-kernel';
import {
  type AbaBruta,
  type LeitorDePlanilha,
  LIMITE_ABAS,
  LIMITE_LINHAS_POR_ABA,
  type LinhaBruta,
  type PlanilhaLida,
  planilhaGrandeDemais,
  planilhaInvalida,
  type ValorCelula,
} from '../domain';
import { inspecionarZip } from './inspecao-zip';

/**
 * A importação só lê valores; o exceljs expandiria estes nós célula a célula. Sem `mergeCells`, a célula mesclada vale
 * só na primeira posição, como está gravada no arquivo.
 */
const NOS_IGNORADOS = ['dataValidations', 'mergeCells'];

const dois = (n: number) => String(n).padStart(2, '0');

function dataUtc(d: Date): ValorCelula {
  if (Number.isNaN(d.getTime())) return null;
  return { data: `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}-${dois(d.getUTCDate())}` };
}

function textoRico(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && 'richText' in v && Array.isArray(v.richText)) {
    return v.richText.map((r: { text?: unknown }) => (typeof r.text === 'string' ? r.text : '')).join('');
  }
  return null;
}

/** Valor do exceljs → `ValorCelula` (sem expor tipos da biblioteca ao domínio). */
function converter(v: unknown): ValorCelula {
  if (v === null || v === undefined) return null;
  // O PostgreSQL não aceita o byte nulo em texto.
  if (typeof v === 'string') return v.replaceAll('\u0000', '');
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return String(v);
  if (v instanceof Date) return dataUtc(v);
  if (typeof v !== 'object') return null;
  if ('error' in v) return typeof v.error === 'string' ? v.error : null;
  if ('formula' in v || 'sharedFormula' in v) return 'result' in v ? converter(v.result) : null;
  if ('richText' in v) return textoRico(v);
  if ('text' in v) return textoRico(v.text);
  return null;
}

function lerAba(ws: ExcelJS.Worksheet): AbaBruta {
  const linhas: LinhaBruta[] = [];
  ws.eachRow({ includeEmpty: false }, (row, numero) => {
    const brutos = Array.isArray(row.values) ? row.values.slice(1) : [];
    const valores = Array.from(brutos, converter);
    while (valores.length > 0 && valores[valores.length - 1] === null) valores.pop();
    if (valores.length > 0) linhas.push({ numero, valores });
  });
  return { nome: ws.name, linhas };
}

/** Lê o `.xlsx` só em memória; os bytes não são gravados nem logados (RNF-09). A API o usa por `LeitorIsolado`. */
export class LeitorExcelJs implements LeitorDePlanilha {
  async ler(bytes: Uint8Array): Promise<Result<PlanilhaLida>> {
    if (bytes.byteLength > TAMANHO_MAXIMO_PLANILHA) return falha(planilhaGrandeDemais());
    const zip = inspecionarZip(bytes);
    if (!zip.ok) return zip;
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) as never, {
        ignoreNodes: NOS_IGNORADOS,
      });
    } catch {
      return falha(planilhaInvalida());
    }
    // ZIP válido que não é pasta de trabalho: o exceljs carrega sem nenhuma planilha.
    if (wb.worksheets.length === 0) return falha(planilhaInvalida());
    if (wb.worksheets.length > LIMITE_ABAS) return falha(planilhaGrandeDemais());
    if (wb.worksheets.some((ws) => ws.actualRowCount > LIMITE_LINHAS_POR_ABA)) {
      return falha(planilhaGrandeDemais());
    }
    const totalDeLinhas = wb.worksheets.reduce((s, ws) => s + ws.actualRowCount, 0);
    if (totalDeLinhas > LIMITE_LINHAS_PLANILHA) return falha(planilhaGrandeDemais());
    try {
      return ok({ abas: wb.worksheets.map(lerAba) });
    } catch {
      return falha(planilhaInvalida());
    }
  }
}
