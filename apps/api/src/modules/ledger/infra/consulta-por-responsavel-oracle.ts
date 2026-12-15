import type { Conexao } from '../../../infra/oracle/conexao';
import { type Centavos, type DataCivil, deDecimalOracle } from '../../../shared-kernel';
import type { ConsultaPorResponsavel } from '../application/consulta-por-responsavel';

type Decimal = number | null;

/** Leitura do `ledger` para o `settlement`: `usuario_id = :usuarioId` em toda tabela (RN-ISO-01). */
export class ConsultaPorResponsavelOracle implements ConsultaPorResponsavel {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async totais(): Promise<{ responsavelId: number; despesas: Centavos; estornos: Centavos }[]> {
    const r = await this.cx.execute<{ RESPONSAVEL_ID: number; DESPESAS: Decimal; ESTORNOS: Decimal }>(
      `SELECT l.responsavel_id,
              SUM(CASE WHEN l.tipo = 'DESPESA' THEN l.valor END) AS despesas,
              SUM(CASE WHEN l.tipo = 'ESTORNO' THEN l.valor END) AS estornos
       FROM lancamento l
       WHERE l.usuario_id = :usuarioId AND l.tipo IN ('DESPESA', 'ESTORNO')
       GROUP BY l.responsavel_id`,
      { usuarioId: this.usuarioId },
    );
    return (r.rows ?? []).map((l) => ({
      responsavelId: l.RESPONSAVEL_ID,
      despesas: deDecimalOracle(l.DESPESAS ?? 0),
      estornos: deDecimalOracle(l.ESTORNOS ?? 0),
    }));
  }

  async movimentos(responsavelId: number, limite: number) {
    const r = await this.cx.execute<{
      ID: number;
      DATA_LANCAMENTO: string;
      ESTABELECIMENTO: string;
      TIPO: 'DESPESA' | 'ESTORNO';
      VALOR: number;
      PARCELA_NUMERO: number | null;
      PARCELA_TOTAL: number | null;
    }>(
      `SELECT * FROM (
         SELECT l.id, TO_CHAR(l.data_lancamento, 'YYYY-MM-DD') AS data_lancamento, l.estabelecimento,
                l.tipo, l.valor, l.parcela_numero, pc.total_parcelas AS parcela_total
         FROM lancamento l
         LEFT JOIN parcelamento pc ON pc.id = l.parcelamento_id AND pc.usuario_id = l.usuario_id
         WHERE l.usuario_id = :usuarioId AND l.responsavel_id = :responsavelId
           AND l.tipo IN ('DESPESA', 'ESTORNO')
         ORDER BY l.data_lancamento DESC, l.id DESC
       ) WHERE ROWNUM <= :limite`,
      { usuarioId: this.usuarioId, responsavelId, limite },
    );
    return (r.rows ?? []).map((l) => ({
      id: l.ID,
      data: l.DATA_LANCAMENTO as DataCivil,
      estabelecimento: l.ESTABELECIMENTO,
      tipo: l.TIPO,
      valor: deDecimalOracle(l.VALOR),
      parcela:
        l.PARCELA_NUMERO !== null && l.PARCELA_TOTAL !== null
          ? { numero: l.PARCELA_NUMERO, total: l.PARCELA_TOTAL }
          : null,
    }));
  }
}
