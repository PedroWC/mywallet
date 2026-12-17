import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import { type Centavos, Competencia, type DataCivil, deDecimal } from '../../../shared-kernel';
import type { ConsultaReserva, MovimentoReserva, RegistroMeta } from '../domain';
import { type TotaisDaCompetencia, totaisPorCompetencia } from './consulta-resumo-postgres';

type Decimal = string | null;
const cent = (v: Decimal | undefined): Centavos => deDecimal(v ?? 0);
const comp = (t: string): Competencia => Competencia.de(Number(t.slice(0, 4)), Number(t.slice(5, 7)));

/** Aportes entram; despesas pagas com a reserva saem (RN-RES-01/02). */
const MOVIMENTO = `(l.tipo = 'APORTE_RESERVA' OR (l.tipo = 'DESPESA' AND l.pago_com_reserva))`;
const SINAL = `CASE l.tipo WHEN 'APORTE_RESERVA' THEN l.valor ELSE -l.valor END`;

const SQL_SALDO_ATE = `
  SELECT SUM(${SINAL}) AS saldo FROM lancamento l
  WHERE l.usuario_id = $1 AND ${MOVIMENTO}
    AND l.data_lancamento <= to_date($2, 'YYYY-MM-DD')`;

const SQL_SALDO_ANTES = `
  SELECT SUM(${SINAL}) AS saldo FROM lancamento l
  WHERE l.usuario_id = $1 AND ${MOVIMENTO}
    AND l.competencia < to_date($2, 'YYYY-MM-DD')`;

const SQL_METAS = `
  SELECT to_char(m.competencia, 'YYYY-MM') AS comp, m.valor_meta, m.pct_receita
  FROM meta_mensal m WHERE m.usuario_id = $1 ORDER BY m.competencia`;

export class ConsultaReservaPostgres implements ConsultaReserva {
  private readonly cacheTotais = new Map<string, Promise<Map<string, TotaisDaCompetencia>>>();

  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async iniciarRetrato(): Promise<void> {
    await this.cx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
  }

  async saldoAte(hoje: DataCivil): Promise<Centavos> {
    const [r] = await consultar<{ saldo: Decimal }>(this.cx, SQL_SALDO_ATE, [this.usuarioId, hoje]);
    return cent(r?.saldo);
  }

  async saldoAntesDe(c: Competencia): Promise<Centavos> {
    const [r] = await consultar<{ saldo: Decimal }>(this.cx, SQL_SALDO_ANTES, [
      this.usuarioId,
      c.primeiroDia(),
    ]);
    return cent(r?.saldo);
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
    const r = await consultar<{ comp: string; valor_meta: Decimal; pct_receita: Decimal }>(
      this.cx,
      SQL_METAS,
      [this.usuarioId],
    );
    return r.map((x) => ({
      competencia: comp(x.comp),
      valor: x.valor_meta === null ? null : deDecimal(x.valor_meta),
      percentual: x.pct_receita === null ? null : Number(x.pct_receita),
    }));
  }
}
