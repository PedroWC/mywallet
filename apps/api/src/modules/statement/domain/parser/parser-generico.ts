import { Competencia } from '../../../../shared-kernel';
import { extrairParcela } from '../descricao';
import type { FaturaExtraida, ItemExtraido } from '../fatura';
import type { FaturaParser } from './fatura-parser';
import { categorizar, inferirData, lerValorBRL } from './texto-fatura';

// Linhas chegam normalizadas (espaços simples, menos ASCII), então ` ` literal evita backtracking.
const ITEM = /^(\d{2}\/\d{2}(?:\/\d{2,4})?) (.+?) (-? ?(?:R\$ ?)?-? ?\d{1,3}(?:\.\d{3})*,\d{2}-?)$/;
const LINHA_TOTAL = /total (da )?fatura|valor total|total a pagar/i;
const VALOR_NA_LINHA = /(?<![\d.,])-? ?(?:R\$ ?)?-? ?\d{1,3}(?:\.\d{3})*,\d{2}-?/;
const VENCIMENTO = /vencimento\D{0,20}?(\d{2}\/\d{2}\/\d{4})/i;
const FECHAMENTO = /fechamento\D{0,20}?(\d{2}\/\d{2}\/\d{4})/i;
const MAX_LINHA = 500;
const MAX_DESCRICAO = 300;
const REFERENCIA = Competencia.de(2026, 12);

interface Lido {
  readonly itens: ItemExtraido[];
  readonly total: number | null;
  readonly vencimento: string | null;
  readonly fechamento: string | null;
}

function normalizarLinha(bruta: string): string {
  // O PostgreSQL não aceita o byte nulo em texto, e um PDF pode trazê-lo.
  return bruta
    .replaceAll('\u0000', '')
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function ler(texto: string, competencia: Competencia): Lido {
  const itens: ItemExtraido[] = [];
  let total: number | null = null;
  let vencimento: string | null = null;
  let fechamento: string | null = null;
  for (const bruta of texto.split(/\r?\n/)) {
    const linha = normalizarLinha(bruta);
    if (!linha || linha.length > MAX_LINHA) continue;
    const m = ITEM.exec(linha);
    if (m) {
      const data = inferirData(m[1] as string, competencia);
      const valor = lerValorBRL(m[3] as string);
      if (data === null || valor === null) continue;
      const descricao = (m[2] as string).slice(0, MAX_DESCRICAO);
      const parcela = extrairParcela(descricao);
      itens.push({
        data,
        descricao,
        valor,
        parcelaNumero: parcela?.numero ?? null,
        parcelaTotal: parcela?.total ?? null,
        categoriaItem: categorizar(descricao, valor),
      });
      continue;
    }
    if (total === null && LINHA_TOTAL.test(linha) && !/anterior/i.test(linha)) {
      const primeiro = VALOR_NA_LINHA.exec(linha)?.[0];
      if (primeiro !== undefined) total = lerValorBRL(primeiro);
      continue;
    }
    if (vencimento === null) {
      const d = VENCIMENTO.exec(linha)?.[1];
      if (d) vencimento = inferirData(d, competencia);
    }
    if (fechamento === null) {
      const d = FECHAMENTO.exec(linha)?.[1];
      if (d) fechamento = inferirData(d, competencia);
    }
  }
  return { itens, total, vencimento, fechamento };
}

/** Parser por regex para qualquer emissor (premissa de Q-01: texto já em linhas). */
export class ParserGenerico implements FaturaParser {
  readonly emissor = 'GENERICO';

  // `suporta` não recebe a competência. Usa REFERENCIA (2026-12) porque só importa haver total e ao
  // menos um item; o ano de `dd/mm` só afeta a data, não a validade (dia/mês inválidos seguem inválidos).
  suporta(texto: string): boolean {
    const l = ler(texto, REFERENCIA);
    return l.total !== null && l.itens.length > 0;
  }

  extrair(texto: string, contexto: { competencia: Competencia }): FaturaExtraida {
    const l = ler(texto, contexto.competencia);
    if (l.total === null || l.itens.length === 0)
      throw new RangeError('Fatura não suportada pelo parser genérico.');
    return {
      emissor: this.emissor,
      totalFatura: l.total,
      dataFechamento: l.fechamento,
      dataVencimento: l.vencimento,
      itens: l.itens,
    };
  }
}
