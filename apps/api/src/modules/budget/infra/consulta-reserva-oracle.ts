import type { Conexao } from '../../../infra/oracle/conexao';
import { type Centavos, Competencia, type DataCivil, deDecimalOracle } from '../../../shared-kernel';
import type { ConsultaReserva, MovimentoReserva, RegistroMeta } from '../domain';

type Decimal = number | null;
const cent = (v: Decimal | undefined): Centavos => deDecimalOracle(v ?? 0);
const comp = (t: string): Competencia => Competencia.de(Number(t.slice(0, 4)), Number(t.slice(5, 7)));

/** Aportes entram; despesas pagas com a reserva saem (RN-RES-01/02). */
const MOVIMENTO = `(l.tipo = 'APORTE_RESERVA' OR (l.tipo = 'DESPESA' AND l.pago_com_reserva = 1))`;
const SINAL = `CASE l.tipo WHEN 'APORTE_RESERVA' THEN l.valor ELSE -l.valor END`;

const SQL_SALDO_ATE = `
  SELECT SUM(${SINAL}) AS saldo FROM lancamento l
  WHERE l.usuario_id = :usuarioId AND ${MOVIMENTO}
    AND l.data_lancamento <= TO_DATE(:hoje, 'YYYY-MM-DD')`;

const SQL_SALDO_ANTES = `
  SELECT SUM(${SINAL}) AS saldo FROM lancamento l
  WHERE l.usuario_id = :usuarioId AND ${MOVIMENTO}
    AND l.competencia < TO_DATE(:comp, 'YYYY-MM-DD')`;

const SQL_MOVIMENTOS = `
  SELECT TO_CHAR(l.competencia, 'YYYY-MM') AS comp,
         SUM(CASE WHEN l.tipo = 'APORTE_RESERVA' THEN l.valor END) AS aportes,
         SUM(CASE WHEN l.tipo = 'DESPESA' THEN l.valor END) AS retiradas
  FROM lancamento l
  WHERE l.usuario_id = :usuarioId AND ${MOVIMENTO}
    AND l.competencia BETWEEN TO_DATE(:de, 'YYYY-MM-DD') AND TO_DATE(:ate, 'YYYY-MM-DD')
  GROUP BY TO_CHAR(l.competencia, 'YYYY-MM')`;

const SQL_RECEITAS = `
  SELECT TO_CHAR(l.competencia, 'YYYY-MM') AS comp, SUM(l.valor) AS total
  FROM lancamento l
  WHERE l.usuario_id = :usuarioId AND l.tipo = 'RECEITA'
    AND l.competencia BETWEEN TO_DATE(:de, 'YYYY-MM-DD') AND TO_DATE(:ate, 'YYYY-MM-DD')
  GROUP BY TO_CHAR(l.competencia, 'YYYY-MM')`;

const SQL_METAS = `
  SELECT TO_CHAR(m.competencia, 'YYYY-MM') AS comp, m.valor_meta, m.pct_receita
  FROM meta_mensal m WHERE m.usuario_id = :usuarioId ORDER BY m.competencia`;

export class ConsultaReservaOracle implements ConsultaReserva {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async iniciarRetrato(): Promise<void> {
    await this.cx.execute('SET TRANSACTION READ ONLY');
  }

  async saldoAte(hoje: DataCivil): Promise<Centavos> {
    const r = await this.cx.execute<{ SALDO: Decimal }>(SQL_SALDO_ATE, { usuarioId: this.usuarioId, hoje });
    return cent(r.rows?.[0]?.SALDO);
  }

  async saldoAntesDe(c: Competencia): Promise<Centavos> {
    const r = await this.cx.execute<{ SALDO: Decimal }>(SQL_SALDO_ANTES, {
      usuarioId: this.usuarioId,
      comp: c.primeiroDia(),
    });
    return cent(r.rows?.[0]?.SALDO);
  }

  async movimentos(de: Competencia, ate: Competencia): Promise<MovimentoReserva[]> {
    const r = await this.cx.execute<{ COMP: string; APORTES: Decimal; RETIRADAS: Decimal }>(SQL_MOVIMENTOS, {
      usuarioId: this.usuarioId,
      de: de.primeiroDia(),
      ate: ate.primeiroDia(),
    });
    return (r.rows ?? []).map((x) => ({
      competencia: comp(x.COMP),
      aportes: cent(x.APORTES),
      retiradas: cent(x.RETIRADAS),
    }));
  }

  async receitas(de: Competencia, ate: Competencia): Promise<Map<string, Centavos>> {
    const r = await this.cx.execute<{ COMP: string; TOTAL: Decimal }>(SQL_RECEITAS, {
      usuarioId: this.usuarioId,
      de: de.primeiroDia(),
      ate: ate.primeiroDia(),
    });
    return new Map((r.rows ?? []).map((x) => [x.COMP, cent(x.TOTAL)]));
  }

  async registrosDeMeta(): Promise<RegistroMeta[]> {
    const r = await this.cx.execute<{ COMP: string; VALOR_META: Decimal; PCT_RECEITA: Decimal }>(SQL_METAS, {
      usuarioId: this.usuarioId,
    });
    return (r.rows ?? []).map((x) => ({
      competencia: comp(x.COMP),
      valor: x.VALOR_META === null ? null : deDecimalOracle(x.VALOR_META),
      percentual: x.PCT_RECEITA === null ? null : Number(x.PCT_RECEITA),
    }));
  }
}
