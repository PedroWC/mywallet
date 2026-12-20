import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import { type Centavos, type DataCivil, deDecimal } from '../../../shared-kernel';
import type { ConsultaPorResponsavel } from '../application/consulta-por-responsavel';

type Decimal = string | null;

/** RN-DIV-03: a parte de cada responsável (view `lancamento_parte`), não o valor inteiro do lançamento. */
/** Leitura do `ledger` para o `settlement`: `usuario_id` em toda tabela (RN-ISO-01). */
export class ConsultaPorResponsavelPostgres implements ConsultaPorResponsavel {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async totais(): Promise<{ responsavelId: number; despesas: Centavos; estornos: Centavos }[]> {
    const r = await consultar<{ responsavel_id: number; despesas: Decimal; estornos: Decimal }>(
      this.cx,
      `SELECT l.responsavel_id,
              SUM(CASE WHEN l.tipo = 'DESPESA' THEN l.valor END) AS despesas,
              SUM(CASE WHEN l.tipo = 'ESTORNO' THEN l.valor END) AS estornos
       FROM lancamento_parte l
       WHERE l.usuario_id = $1 AND l.tipo IN ('DESPESA', 'ESTORNO')
       GROUP BY l.responsavel_id`,
      [this.usuarioId],
    );
    return r.map((l) => ({
      responsavelId: l.responsavel_id,
      despesas: deDecimal(l.despesas ?? 0),
      estornos: deDecimal(l.estornos ?? 0),
    }));
  }

  async movimentos(responsavelId: number, limite: number) {
    const r = await consultar<{
      id: number;
      data_lancamento: string;
      estabelecimento: string;
      tipo: 'DESPESA' | 'ESTORNO';
      valor: string;
      parcela_numero: number | null;
      parcela_total: number | null;
    }>(
      this.cx,
      `SELECT l.id, to_char(l.data_lancamento, 'YYYY-MM-DD') AS data_lancamento, l.estabelecimento,
              l.tipo, l.valor, l.parcela_numero, pc.total_parcelas AS parcela_total
       FROM lancamento_parte l
       LEFT JOIN parcelamento pc ON pc.id = l.parcelamento_id AND pc.usuario_id = l.usuario_id
       WHERE l.usuario_id = $1 AND l.responsavel_id = $2 AND l.tipo IN ('DESPESA', 'ESTORNO')
       ORDER BY l.data_lancamento DESC, l.id DESC
       LIMIT $3`,
      [this.usuarioId, responsavelId, limite],
    );
    return r.map((l) => ({
      id: l.id,
      data: l.data_lancamento as DataCivil,
      estabelecimento: l.estabelecimento,
      tipo: l.tipo,
      valor: deDecimal(l.valor),
      parcela:
        l.parcela_numero !== null && l.parcela_total !== null
          ? { numero: l.parcela_numero, total: l.parcela_total }
          : null,
    }));
  }
}
