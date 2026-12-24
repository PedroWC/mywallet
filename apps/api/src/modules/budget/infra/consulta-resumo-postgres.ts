import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import { type Centavos, type Competencia, type DataCivil, deDecimal } from '../../../shared-kernel';
import type {
  AgregadosDoMes,
  ConsultaResumoMes,
  TipoMeio,
  TotalPorCategoria,
  TotalPorMeio,
  TotalPorResponsavel,
} from '../domain';

type Decimal = string | null;

type LinhaTotais = {
  comp: string;
  receitas: Decimal;
  despesas_fixas: Decimal;
  despesas_variaveis: Decimal;
  estornos: Decimal;
  variaveis_ate_hoje: Decimal;
  estornos_ate_hoje: Decimal;
  aportes: Decimal;
  necessidades: Decimal;
  desejos: Decimal;
  poupanca: Decimal;
  nao_classificado: Decimal;
  retiradas: Decimal;
};

/** Soma do banco (`numeric` exato) para centavos inteiros, sem acumular em ponto flutuante (ADR-03). */
const cent = (v: Decimal | undefined): Centavos => deDecimal(v ?? 0);

/**
 * `lancamento_parte` (migração 009): uma linha por responsável do lançamento, com a parte dele; sem divisão é o
 * próprio lançamento. A soma das partes é o valor do lançamento, então totais por meio, categoria e mês não mudam;
 * só a atribuição por responsável (RN-DIV-03).
 *
 * Linhas da competência com as marcas usadas nas somas:
 * - `conta`: entra no saldo e no 50/30/20 (titular, ou terceiros com `incluir_terceiros_no_saldo`, RN-ARE-04);
 * - `fixo`: recorrência ou parcela (RN-MES-02); `consumo`: DESPESA − ESTORNO (RN-LAN-01);
 * - `ate_hoje`: data entre o 1º dia do mês civil de hoje e hoje (gasto por dia, RN-MES-05).
 */
const SQL_TOTAIS = `
  SELECT to_char(x.competencia, 'YYYY-MM') AS comp,
    -- Receita de todos os responsáveis: NÃO depende de incluir_terceiros_no_saldo (RN-ARE-04 só fala de
    -- despesas). A meta percentual (reserva, resumo e anual) usa esta soma.
    SUM(CASE WHEN x.tipo = 'RECEITA' THEN x.valor END) AS receitas,
    SUM(CASE WHEN x.tipo = 'DESPESA' AND x.conta = 1 AND NOT x.pago_com_reserva AND x.fixo = 1
             THEN x.valor END) AS despesas_fixas,
    SUM(CASE WHEN x.tipo = 'DESPESA' AND x.conta = 1 AND NOT x.pago_com_reserva AND x.fixo = 0
             THEN x.valor END) AS despesas_variaveis,
    SUM(CASE WHEN x.tipo = 'ESTORNO' AND x.conta = 1 THEN x.valor END) AS estornos,
    SUM(CASE WHEN x.tipo = 'DESPESA' AND x.conta = 1 AND NOT x.pago_com_reserva AND x.fixo = 0
              AND x.ate_hoje = 1 THEN x.valor END) AS variaveis_ate_hoje,
    SUM(CASE WHEN x.tipo = 'ESTORNO' AND x.conta = 1 AND x.ate_hoje = 1 THEN x.valor END) AS estornos_ate_hoje,
    SUM(CASE WHEN x.tipo = 'APORTE_RESERVA' THEN x.valor END) AS aportes,
    SUM(CASE WHEN x.conta = 1 AND NOT x.pago_com_reserva AND x.grupo = 'NECESSIDADES'
             THEN x.consumo END) AS necessidades,
    SUM(CASE WHEN x.conta = 1 AND NOT x.pago_com_reserva AND x.grupo = 'DESEJOS'
             THEN x.consumo END) AS desejos,
    SUM(CASE WHEN x.conta = 1 AND NOT x.pago_com_reserva AND x.grupo = 'POUPANCA_DIVIDAS'
             THEN x.consumo END) AS poupanca,
    SUM(CASE WHEN x.conta = 1 AND NOT x.pago_com_reserva AND x.grupo IS NULL
             THEN x.consumo END) AS nao_classificado,
    SUM(CASE WHEN x.tipo = 'DESPESA' AND x.pago_com_reserva THEN x.valor END) AS retiradas
  FROM (
    SELECT l.competencia, l.tipo, l.valor, l.pago_com_reserva, r.titular, c.grupo_orcamento AS grupo,
           CASE WHEN r.titular OR $6::boolean THEN 1 ELSE 0 END AS conta,
           CASE WHEN l.recorrencia_id IS NOT NULL OR l.parcelamento_id IS NOT NULL THEN 1 ELSE 0 END AS fixo,
           CASE WHEN l.data_lancamento BETWEEN to_date($5, 'YYYY-MM-DD') AND to_date($4, 'YYYY-MM-DD')
                THEN 1 ELSE 0 END AS ate_hoje,
           CASE l.tipo WHEN 'DESPESA' THEN l.valor WHEN 'ESTORNO' THEN -l.valor END AS consumo
    FROM lancamento_parte l
    JOIN responsavel r ON r.id = l.responsavel_id AND r.usuario_id = $1
    LEFT JOIN categoria c ON c.id = l.categoria_id AND c.usuario_id = $1
    WHERE l.usuario_id = $1
      AND l.competencia BETWEEN to_date($2, 'YYYY-MM-DD') AND to_date($3, 'YYYY-MM-DD')
  ) x
  GROUP BY to_char(x.competencia, 'YYYY-MM')`;

export type TotaisDaCompetencia = AgregadosDoMes & { retiradasReserva: Centavos };

/**
 * Fonte única dos totais por competência (resumo do mês e relatório anual): um `GROUP BY` de `de` a `ate`;
 * só aparecem competências com lançamentos. Retiradas = DESPESA paga com a reserva, de todos os responsáveis.
 */
export async function totaisPorCompetencia(
  cx: Conexao,
  usuarioId: number,
  de: Competencia,
  ate: Competencia,
  o: { hoje: DataCivil; incluirTerceiros: boolean },
): Promise<Map<string, TotaisDaCompetencia>> {
  const r = await consultar<LinhaTotais>(cx, SQL_TOTAIS, [
    usuarioId,
    de.primeiroDia(),
    ate.primeiroDia(),
    o.hoje,
    `${o.hoje.slice(0, 8)}01`,
    o.incluirTerceiros,
  ]);
  return new Map(r.map((t) => [t.comp, paraTotais(t)]));
}

/** RN-MES-08: gasto líquido por dia (variáveis − estornos), mesmas exclusões de `variaveis_ate_hoje`. */
const SQL_GASTO_DIARIO = `
  SELECT EXTRACT(DAY FROM l.data_lancamento)::int AS dia,
         SUM(CASE l.tipo WHEN 'DESPESA' THEN l.valor ELSE -l.valor END) AS total
  FROM lancamento_parte l
  JOIN responsavel r ON r.id = l.responsavel_id AND r.usuario_id = $1
  WHERE l.usuario_id = $1
    AND l.competencia = to_date($2, 'YYYY-MM-DD')
    AND l.tipo IN ('DESPESA', 'ESTORNO')
    AND NOT (l.tipo = 'DESPESA' AND l.pago_com_reserva)
    AND l.recorrencia_id IS NULL AND l.parcelamento_id IS NULL
    AND (r.titular OR $4::boolean)
    AND l.data_lancamento BETWEEN to_date($2, 'YYYY-MM-DD') AND to_date($3, 'YYYY-MM-DD')
  GROUP BY 1
  ORDER BY 1`;

const paraTotais = (t: LinhaTotais | undefined): TotaisDaCompetencia => {
  const aportes = cent(t?.aportes);
  return {
    receitas: cent(t?.receitas),
    despesasFixas: cent(t?.despesas_fixas),
    despesasVariaveis: cent(t?.despesas_variaveis),
    estornos: cent(t?.estornos),
    variaveisAteHoje: cent(t?.variaveis_ate_hoje),
    estornosAteHoje: cent(t?.estornos_ate_hoje),
    aportes,
    gastoDiario: [],
    porMeio: [],
    porResponsavel: [],
    porCategoria: [],
    consumoPorGrupo: {
      NECESSIDADES: cent(t?.necessidades),
      DESEJOS: cent(t?.desejos),
      // RN-ORC-04: o aporte à reserva conta em POUPANCA_DIVIDAS.
      POUPANCA_DIVIDAS: cent(t?.poupanca) + aportes,
    },
    naoClassificado: cent(t?.nao_classificado),
    fixosPendentes: 0,
    pendentesClassificacao: 0,
    retiradasReserva: cent(t?.retiradas),
  };
};

const CONSUMO = `SUM(CASE l.tipo WHEN 'DESPESA' THEN l.valor ELSE -l.valor END)`;
const DA_COMPETENCIA = `l.usuario_id = $1 AND l.competencia = to_date($2, 'YYYY-MM-DD')
  AND l.tipo IN ('DESPESA', 'ESTORNO')`;

/** RN-MES-06: fatura prevista por meio, de todos os responsáveis, com reserva. */
const SQL_POR_MEIO = `
  SELECT m.id, m.nome, m.tipo, ${CONSUMO} AS total
  FROM lancamento_parte l JOIN meio_pagamento m ON m.id = l.meio_pagamento_id AND m.usuario_id = $1
  WHERE ${DA_COMPETENCIA}
  GROUP BY m.id, m.nome, m.tipo
  ORDER BY total DESC, m.nome`;

/** RN-RES-03: por responsável e por categoria incluem as despesas pagas com a reserva. */
const SQL_POR_RESPONSAVEL = `
  SELECT r.id, r.nome, r.titular, ${CONSUMO} AS total
  FROM lancamento_parte l JOIN responsavel r ON r.id = l.responsavel_id AND r.usuario_id = $1
  WHERE ${DA_COMPETENCIA}
  GROUP BY r.id, r.nome, r.titular
  ORDER BY total DESC, r.nome`;

const SQL_POR_CATEGORIA = `
  SELECT c.id, c.nome, ${CONSUMO} AS total
  FROM lancamento_parte l LEFT JOIN categoria c ON c.id = l.categoria_id AND c.usuario_id = $1
  WHERE ${DA_COMPETENCIA}
  GROUP BY c.id, c.nome
  ORDER BY total DESC, c.nome NULLS LAST`;

/** RN-TET-04: mesmas condições dos grupos em `SQL_TOTAIS` (`conta = 1 AND NOT pago_com_reserva`). */
const SQL_CONSUMO_POR_CATEGORIA = `
  SELECT l.categoria_id AS id, ${CONSUMO} AS total
  FROM lancamento_parte l JOIN responsavel r ON r.id = l.responsavel_id AND r.usuario_id = $1
  WHERE ${DA_COMPETENCIA}
    AND l.categoria_id IS NOT NULL AND NOT l.pago_com_reserva AND (r.titular OR $3::boolean)
  GROUP BY l.categoria_id`;

/** HU-14 #1: fixos que cobrem a competência e ainda não foram gerados; RN-LAN-06: sem categoria, todos os meses. */
const SQL_PENDENCIAS = `
  SELECT
    (SELECT COUNT(*) FROM recorrencia rc
      WHERE rc.usuario_id = $1 AND rc.ativa
        AND rc.inicio_competencia <= to_date($2, 'YYYY-MM-DD')
        AND (rc.fim_competencia IS NULL OR rc.fim_competencia >= to_date($2, 'YYYY-MM-DD'))
        AND NOT EXISTS (SELECT 1 FROM lancamento l
                         WHERE l.usuario_id = $1 AND l.recorrencia_id = rc.id
                           AND l.competencia = to_date($2, 'YYYY-MM-DD'))) AS fixos_pendentes,
    (SELECT COUNT(*) FROM lancamento l
      WHERE l.usuario_id = $1 AND l.categoria_id IS NULL
        AND l.tipo IN ('DESPESA', 'ESTORNO')) AS pendentes_classificacao`;

/** Leitura agregada do `budget` (RNF-12): `usuario_id` em toda tabela (RN-ISO-01). */
export class ConsultaResumoPostgres implements ConsultaResumoMes {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  /** Primeira instrução da transação na UoW: preferências e as 5 consultas leem o mesmo retrato. */
  async iniciarRetrato(): Promise<void> {
    await this.cx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
  }

  async consumoPorCategoria(c: Competencia, incluirTerceiros: boolean): Promise<Map<number, Centavos>> {
    const linhas = await consultar<{ id: number; total: Decimal }>(this.cx, SQL_CONSUMO_POR_CATEGORIA, [
      this.usuarioId,
      c.primeiroDia(),
      incluirTerceiros,
    ]);
    return new Map(linhas.map((l) => [l.id, cent(l.total)]));
  }

  async agregar(c: Competencia, o: { hoje: DataCivil; incluirTerceiros: boolean }): Promise<AgregadosDoMes> {
    const base = [this.usuarioId, c.primeiroDia()];
    const doMes = (await totaisPorCompetencia(this.cx, this.usuarioId, c, c, o)).get(c.toString());
    const { retiradasReserva: _, ...totais } = doMes ?? paraTotais(undefined);
    const ultimo = c.ultimoDia();
    let fim = ultimo;
    if (o.hoje < fim) fim = o.hoje;
    const dias =
      o.hoje < c.primeiroDia()
        ? []
        : await consultar<{ dia: number; total: Decimal }>(this.cx, SQL_GASTO_DIARIO, [
            this.usuarioId,
            c.primeiroDia(),
            fim,
            o.incluirTerceiros,
          ]);
    const meios = await consultar<{ id: number; nome: string; tipo: TipoMeio; total: Decimal }>(
      this.cx,
      SQL_POR_MEIO,
      base,
    );
    const resps = await consultar<{ id: number; nome: string; titular: boolean; total: Decimal }>(
      this.cx,
      SQL_POR_RESPONSAVEL,
      base,
    );
    const cats = await consultar<{ id: number | null; nome: string | null; total: Decimal }>(
      this.cx,
      SQL_POR_CATEGORIA,
      base,
    );
    const [p] = await consultar<{ fixos_pendentes: number; pendentes_classificacao: number }>(
      this.cx,
      SQL_PENDENCIAS,
      base,
    );
    return {
      ...totais,
      gastoDiario: dias.map((d) => ({ dia: Number(d.dia), total: cent(d.total) })),
      porMeio: meios.map(
        (m): TotalPorMeio => ({ id: m.id, nome: m.nome, tipo: m.tipo, total: cent(m.total) }),
      ),
      porResponsavel: resps.map(
        (r): TotalPorResponsavel => ({ id: r.id, nome: r.nome, titular: r.titular, total: cent(r.total) }),
      ),
      porCategoria: cats.map((k): TotalPorCategoria => ({ id: k.id, nome: k.nome, total: cent(k.total) })),
      fixosPendentes: p?.fixos_pendentes ?? 0,
      pendentesClassificacao: p?.pendentes_classificacao ?? 0,
    };
  }
}
