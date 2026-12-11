import { Competencia } from '../../../../shared-kernel';
import { extrairParcela } from '../descricao';
import type { FaturaExtraida, ItemExtraido } from '../fatura';
import type { FaturaParser } from './fatura-parser';
import { categorizar, inferirData, lerValorBRL } from './texto-fatura';

const ITEM =
  /^(\d{2}\/\d{2}(?:\/\d{2,4})?)\s+(.+?)\s+((?:-\s*)?(?:R\$\s*)?-?\s*\d{1,3}(?:\.\d{3})*,\d{2}-?)$/;
const LINHA_TOTAL = /total\s+(da\s+)?fatura|valor\s+total|total\s+a\s+pagar/i;
const VALOR_NA_LINHA = /(?<![\d.,])(?:-\s*)?(?:R\$\s*)?-?\s*\d{1,3}(?:\.\d{3})*,\d{2}-?/g;
const DATA_COMPLETA = /\d{2}\/\d{2}\/\d{4}/;
const MAX_DESCRICAO = 300;
const REFERENCIA = Competencia.de(2026, 12);

interface Lido {
  readonly itens: ItemExtraido[];
  readonly total: number | null;
  readonly vencimento: string | null;
  readonly fechamento: string | null;
}

function dataDaLinha(linha: string, competencia: Competencia): string | null {
  const m = DATA_COMPLETA.exec(linha);
  return m ? inferirData(m[0], competencia) : null;
}

function ler(texto: string, competencia: Competencia): Lido {
  const itens: ItemExtraido[] = [];
  let total: number | null = null;
  let vencimento: string | null = null;
  let fechamento: string | null = null;
  for (const bruta of texto.split(/\r?\n/)) {
    const linha = bruta.trim();
    if (!linha) continue;
    if (total === null && LINHA_TOTAL.test(linha)) {
      const valores = linha.match(VALOR_NA_LINHA);
      const ultimo = valores?.[valores.length - 1];
      if (ultimo !== undefined) total = lerValorBRL(ultimo);
      continue;
    }
    const m = ITEM.exec(linha);
    if (m) {
      const data = inferirData(m[1] as string, competencia);
      const valor = lerValorBRL(m[3] as string);
      if (data === null || valor === null) continue;
      const descricao = (m[2] as string).replace(/\s+/g, ' ').slice(0, MAX_DESCRICAO);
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
    if (vencimento === null && /vencimento/i.test(linha)) vencimento = dataDaLinha(linha, competencia);
    if (fechamento === null && /fechamento/i.test(linha)) fechamento = dataDaLinha(linha, competencia);
  }
  return { itens, total, vencimento, fechamento };
}

/** Parser por regex para qualquer emissor (premissa de Q-01: texto já em linhas). */
export class ParserGenerico implements FaturaParser {
  readonly emissor = 'GENERICO';

  // Sem a competência o ano de `dd/mm` é irrelevante para saber se há itens: usa uma fixa.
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
