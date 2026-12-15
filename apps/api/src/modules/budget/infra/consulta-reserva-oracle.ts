import type { Conexao } from '../../../infra/oracle/conexao';
import { type Centavos, Competencia, type DataCivil, deDecimalOracle } from '../../../shared-kernel';
import type { ConsultaReserva, MovimentoReserva, RegistroMeta } from '../domain';
import { type TotaisDaCompetencia, totaisPorCompetencia } from './consulta-resumo-oracle';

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

const SQL_METAS = `
  SELECT TO_CHAR(m.competencia, 'YYYY-MM') AS comp, m.valor_meta, m.pct_receita
  FROM meta_mensal m WHERE m.usuario_id = :usuarioId ORDER BY m.competencia`;

export class ConsultaReservaOracle implements ConsultaReserva {
  private readonly cacheTotais = new Map<string, Promise<Map<string, TotaisDaCompetencia>>>();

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
    return [...(await this.totais(de, ate))].map(([c, t]) => ({
      competencia: comp(c),
      aportes: t.aportes,
      retiradas: t.retiradasReserva,
    }));
  }

  async receitas(de: Competencia, ate: Competencia): Promise<Map<string, Centavos>> {
    return new Map([...(await this.totais(de, ate))].map(([c, t]) => [c, t.receitas]));
  }

  /**
   * Mesma fonte do resumo do mês e do relatório anual (`totaisPorCompetencia`), para as três telas não
   * divergirem. Aportes, retiradas e receitas não dependem de `incluirTerceiros` nem de `hoje`; a leitura é
   * feita uma vez por intervalo dentro da transação.
   */
  private totais(de: Competencia, ate: Competencia): Promise<Map<string, TotaisDaCompetencia>> {
    const chave = `${de.toString()}|${ate.toString()}`;
    let t = this.cacheTotais.get(chave);
    if (!t) {
      t = totaisPorCompetencia(this.cx, this.usuarioId, de, ate, {
        hoje: ate.primeiroDia(),
        incluirTerceiros: false,
      });
      this.cacheTotais.set(chave, t);
    }
    return t;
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
