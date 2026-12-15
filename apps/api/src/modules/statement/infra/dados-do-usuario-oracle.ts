import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/oracle/conexao';
import { isoOuNulo, linhas } from '../../../infra/oracle/linhas';
import { deDecimalOracle } from '../../../shared-kernel';

type LinhaFatura = {
  ID: number;
  MEIO_PAGAMENTO_ID: number;
  COMPETENCIA: string;
  DATA_FECHAMENTO: string | null;
  DATA_VENCIMENTO: string | null;
  TOTAL_FATURA: number;
  STATUS: string;
  DIFERENCA_EXTRACAO: number;
  NOTA_FECHAMENTO: string | null;
  IMPORTADA_EM: Date;
  FECHADA_EM: Date | null;
};

type LinhaItem = {
  ID: number;
  FATURA_ID: number;
  DATA_ITEM: string;
  DESCRICAO_ORIGINAL: string;
  VALOR: number;
  PARCELA_NUMERO: number | null;
  PARCELA_TOTAL: number | null;
  CATEGORIA_ITEM: string;
  STATUS: string;
  LANCAMENTO_ID: number | null;
  NOTA: string | null;
};

/**
 * Exporta e remove as faturas do usuário com os itens (RN-ISO-01). Sem `hash_arquivo` nem
 * `descricao_normalizada`; o PDF nunca é guardado (D-06).
 */
export class DadosStatementOracle implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const b = { usuarioId };
    const faturas = await linhas<LinhaFatura>(
      cx,
      `SELECT id, meio_pagamento_id, TO_CHAR(competencia, 'YYYY-MM') AS competencia,
              TO_CHAR(data_fechamento, 'YYYY-MM-DD') AS data_fechamento,
              TO_CHAR(data_vencimento, 'YYYY-MM-DD') AS data_vencimento, total_fatura, status,
              diferenca_extracao, nota_fechamento, importada_em, fechada_em
       FROM fatura WHERE usuario_id = :usuarioId ORDER BY id`,
      b,
    );
    const itens = await linhas<LinhaItem>(
      cx,
      `SELECT id, fatura_id, TO_CHAR(data_item, 'YYYY-MM-DD') AS data_item, descricao_original, valor,
              parcela_numero, parcela_total, categoria_item, status, lancamento_id, nota
       FROM fatura_item WHERE usuario_id = :usuarioId ORDER BY id`,
      b,
    );
    const porFatura = new Map<number, unknown[]>();
    for (const l of itens) {
      const lista = porFatura.get(l.FATURA_ID) ?? [];
      lista.push({
        id: l.ID,
        data: l.DATA_ITEM,
        descricaoOriginal: l.DESCRICAO_ORIGINAL,
        valor: deDecimalOracle(l.VALOR),
        parcela:
          l.PARCELA_NUMERO === null ? null : { numero: l.PARCELA_NUMERO, total: l.PARCELA_TOTAL as number },
        categoria: l.CATEGORIA_ITEM,
        status: l.STATUS,
        lancamentoId: l.LANCAMENTO_ID,
        nota: l.NOTA,
      });
      porFatura.set(l.FATURA_ID, lista);
    }
    return {
      faturas: faturas.map((l) => ({
        id: l.ID,
        meioPagamentoId: l.MEIO_PAGAMENTO_ID,
        competencia: l.COMPETENCIA,
        dataFechamento: l.DATA_FECHAMENTO,
        dataVencimento: l.DATA_VENCIMENTO,
        total: deDecimalOracle(l.TOTAL_FATURA),
        status: l.STATUS,
        diferencaExtracao: deDecimalOracle(l.DIFERENCA_EXTRACAO),
        notaFechamento: l.NOTA_FECHAMENTO,
        importadaEm: l.IMPORTADA_EM.toISOString(),
        fechadaEm: isoOuNulo(l.FECHADA_EM),
        itens: porFatura.get(l.ID) ?? [],
      })),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    for (const sql of [
      'DELETE FROM fatura_item WHERE usuario_id = :usuarioId',
      'DELETE FROM fatura WHERE usuario_id = :usuarioId',
    ]) {
      await cx.execute(sql, { usuarioId });
    }
  }
}
