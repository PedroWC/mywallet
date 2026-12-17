import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar, isoOuNulo } from '../../../infra/postgres/linhas';
import { deDecimal } from '../../../shared-kernel';

type LinhaFatura = {
  id: number;
  meio_pagamento_id: number;
  competencia: string;
  data_fechamento: string | null;
  data_vencimento: string | null;
  total_fatura: string;
  status: string;
  diferenca_extracao: string;
  nota_fechamento: string | null;
  importada_em: Date;
  fechada_em: Date | null;
};

type LinhaItem = {
  id: number;
  fatura_id: number;
  data_item: string;
  descricao_original: string;
  valor: string;
  parcela_numero: number | null;
  parcela_total: number | null;
  categoria_item: string;
  status: string;
  lancamento_id: number | null;
  nota: string | null;
};

/**
 * Exporta e remove as faturas do usuário com os itens (RN-ISO-01). Sem `hash_arquivo` nem
 * `descricao_normalizada`; o PDF nunca é guardado (D-06).
 */
export class DadosStatementPostgres implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const b = [usuarioId];
    const faturas = await consultar<LinhaFatura>(
      cx,
      `SELECT id, meio_pagamento_id, to_char(competencia, 'YYYY-MM') AS competencia,
              to_char(data_fechamento, 'YYYY-MM-DD') AS data_fechamento,
              to_char(data_vencimento, 'YYYY-MM-DD') AS data_vencimento, total_fatura, status,
              diferenca_extracao, nota_fechamento, importada_em, fechada_em
       FROM fatura WHERE usuario_id = $1 ORDER BY id`,
      b,
    );
    const itens = await consultar<LinhaItem>(
      cx,
      `SELECT id, fatura_id, to_char(data_item, 'YYYY-MM-DD') AS data_item, descricao_original, valor,
              parcela_numero, parcela_total, categoria_item, status, lancamento_id, nota
       FROM fatura_item WHERE usuario_id = $1 ORDER BY id`,
      b,
    );
    const porFatura = new Map<number, unknown[]>();
    for (const l of itens) {
      const lista = porFatura.get(l.fatura_id) ?? [];
      lista.push({
        id: l.id,
        data: l.data_item,
        descricaoOriginal: l.descricao_original,
        valor: deDecimal(l.valor),
        parcela:
          l.parcela_numero === null ? null : { numero: l.parcela_numero, total: l.parcela_total as number },
        categoria: l.categoria_item,
        status: l.status,
        lancamentoId: l.lancamento_id,
        nota: l.nota,
      });
      porFatura.set(l.fatura_id, lista);
    }
    return {
      faturas: faturas.map((l) => ({
        id: l.id,
        meioPagamentoId: l.meio_pagamento_id,
        competencia: l.competencia,
        dataFechamento: l.data_fechamento,
        dataVencimento: l.data_vencimento,
        total: deDecimal(l.total_fatura),
        status: l.status,
        diferencaExtracao: deDecimal(l.diferenca_extracao),
        notaFechamento: l.nota_fechamento,
        importadaEm: l.importada_em.toISOString(),
        fechadaEm: isoOuNulo(l.fechada_em),
        itens: porFatura.get(l.id) ?? [],
      })),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    for (const sql of [
      'DELETE FROM fatura_item WHERE usuario_id = $1',
      'DELETE FROM fatura WHERE usuario_id = $1',
    ]) {
      await executar(cx, sql, [usuarioId]);
    }
  }
}
