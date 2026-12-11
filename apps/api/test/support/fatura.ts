import { gerarPdfSintetico, linhasDeFatura } from './pdf-sintetico';

/** Itens do PDF de HU-18 #1 / HU-19 #7 (total impresso 78,91 = soma com sinal). */
export const ITENS_FATURA_DEZEMBRO = [
  '15/12 COMPER 45,90',
  '09/12 DROGARIA 12,50',
  '11/12 FOOD TO SAVE 20,51',
  '10/12 PAGAMENTO RECEBIDO -100,00',
  '10/12 SALDO ANTERIOR 100,00',
];

/** PDF sintético no formato do parser genérico; `idArquivo` fixa o `/ID` (bytes determinísticos). */
export function pdfDeFatura(
  itens: string[] = ITENS_FATURA_DEZEMBRO,
  total = '78,91',
  opcoes: { senha?: string; idArquivo?: string } = {},
): Uint8Array {
  return gerarPdfSintetico({ paginas: [linhasDeFatura(itens, total)], ...opcoes });
}

export type CamposFatura = {
  meioPagamentoId: number | string;
  competencia?: string;
  substituir?: boolean;
  senha?: string;
};

/** Multipart de `POST /faturas/importar`. */
export function formularioDaFatura(
  bytes: Uint8Array | Blob | null,
  campos: CamposFatura,
  nome = 'fatura.pdf',
): FormData {
  const f = new FormData();
  if (bytes !== null) {
    f.append('arquivo', bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart]), nome);
  }
  f.append('meioPagamentoId', String(campos.meioPagamentoId));
  f.append('competencia', campos.competencia ?? '2026-12');
  if (campos.substituir !== undefined) f.append('substituir', String(campos.substituir));
  if (campos.senha !== undefined) f.append('senha', campos.senha);
  return f;
}
