import type { Conexao } from '../../../infra/oracle/conexao';
import { type Centavos, Competencia, deDecimalOracle } from '../../../shared-kernel';
import type { ConsultaAnual, LinhaMensal } from '../domain';

type Decimal = number | null;
const cent = (v: Decimal | undefined): Centavos => deDecimalOracle(v ?? 0);

/**
 * Mesma semântica de `SQL_TOTAIS` do resumo do mês, por competência: `conta` = titular ou terceiros
 * incluídos (RN-ARE-04); despesas do mês = DESPESA sem reserva − ESTORNO (RN-MES-03); retiradas da reserva
 * somam DESPESA com reserva de todos os responsáveis (RN-RES-02).
 */
const SQL_ANO = `
  SELECT TO_CHAR(x.competencia, 'YYYY-MM') AS comp,
    SUM(CASE WHEN x.tipo = 'RECEITA' THEN x.valor END) AS receitas,
    SUM(CASE WHEN x.tipo = 'DESPESA' AND x.conta = 1 AND x.pago_com_reserva = 0 THEN x.valor
             WHEN x.tipo = 'ESTORNO' AND x.conta = 1 THEN -x.valor END) AS despesas,
    SUM(CASE WHEN x.tipo = 'APORTE_RESERVA' THEN x.valor END) AS aportes,
    SUM(CASE WHEN x.tipo = 'DESPESA' AND x.pago_com_reserva = 1 THEN x.valor END) AS retiradas
  FROM (
    SELECT l.competencia, l.tipo, l.valor, l.pago_com_reserva,
           CASE WHEN r.titular = 1 OR :incluirTerceiros = 1 THEN 1 ELSE 0 END AS conta
    FROM lancamento l
    JOIN responsavel r ON r.id = l.responsavel_id AND r.usuario_id = :usuarioId
    WHERE l.usuario_id = :usuarioId
      AND l.competencia BETWEEN TO_DATE(:de, 'YYYY-MM-DD') AND TO_DATE(:ate, 'YYYY-MM-DD')
  ) x
  GROUP BY TO_CHAR(x.competencia, 'YYYY-MM')`;

export class ConsultaAnualOracle implements ConsultaAnual {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async iniciarRetrato(): Promise<void> {
    await this.cx.execute('SET TRANSACTION READ ONLY');
  }

  async agregarAno(ano: number, o: { incluirTerceiros: boolean }): Promise<LinhaMensal[]> {
    const r = await this.cx.execute<{
      COMP: string;
      RECEITAS: Decimal;
      DESPESAS: Decimal;
      APORTES: Decimal;
      RETIRADAS: Decimal;
    }>(SQL_ANO, {
      usuarioId: this.usuarioId,
      incluirTerceiros: o.incluirTerceiros ? 1 : 0,
      de: Competencia.de(ano, 1).primeiroDia(),
      ate: Competencia.de(ano, 12).primeiroDia(),
    });
    return (r.rows ?? []).map((x) => ({
      competencia: Competencia.de(Number(x.COMP.slice(0, 4)), Number(x.COMP.slice(5, 7))),
      receitas: cent(x.RECEITAS),
      despesasDoMes: cent(x.DESPESAS),
      aportes: cent(x.APORTES),
      retiradasReserva: cent(x.RETIRADAS),
    }));
  }
}
