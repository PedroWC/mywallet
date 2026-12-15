import type { Conexao } from '../../../infra/oracle/conexao';
import { type Centavos, type Competencia, type DataCivil, deDecimalOracle } from '../../../shared-kernel';
import type {
  AgregadosDoMes,
  ConsultaResumoMes,
  TipoMeio,
  TotalPorCategoria,
  TotalPorMeio,
  TotalPorResponsavel,
} from '../domain';

type Decimal = number | null;

type LinhaTotais = {
  COMP: string;
  RECEITAS: Decimal;
  DESPESAS_FIXAS: Decimal;
  DESPESAS_VARIAVEIS: Decimal;
  ESTORNOS: Decimal;
  VARIAVEIS_ATE_HOJE: Decimal;
  ESTORNOS_ATE_HOJE: Decimal;
  APORTES: Decimal;
  NECESSIDADES: Decimal;
  DESEJOS: Decimal;
  POUPANCA: Decimal;
  NAO_CLASSIFICADO: Decimal;
  RETIRADAS: Decimal;
};

/** Soma do Oracle (`NUMBER` exato) para centavos inteiros, sem acumular em ponto flutuante (ADR-03). */
const cent = (v: Decimal | undefined): Centavos => deDecimalOracle(v ?? 0);

/**
 * Linhas da competência com as marcas usadas nas somas:
 * - `conta`: entra no saldo e no 50/30/20 (titular, ou terceiros com `incluir_terceiros_no_saldo`, RN-ARE-04);
 * - `fixo`: recorrência ou parcela (RN-MES-02); `consumo`: DESPESA − ESTORNO (RN-LAN-01);
 * - `ate_hoje`: data entre o 1º dia do mês civil de hoje e hoje (gasto por dia, RN-MES-05).
 */
const SQL_TOTAIS = `
  SELECT TO_CHAR(x.competencia, 'YYYY-MM') AS comp,
    -- Receita de todos os responsáveis: NÃO depende de incluir_terceiros_no_saldo (RN-ARE-04 só fala de
    -- despesas). A meta percentual (reserva, resumo e anual) usa esta soma.
    SUM(CASE WHEN x.tipo = 'RECEITA' THEN x.valor END) AS receitas,
    SUM(CASE WHEN x.tipo = 'DESPESA' AND x.conta = 1 AND x.pago_com_reserva = 0 AND x.fixo = 1
             THEN x.valor END) AS despesas_fixas,
    SUM(CASE WHEN x.tipo = 'DESPESA' AND x.conta = 1 AND x.pago_com_reserva = 0 AND x.fixo = 0
             THEN x.valor END) AS despesas_variaveis,
    SUM(CASE WHEN x.tipo = 'ESTORNO' AND x.conta = 1 THEN x.valor END) AS estornos,
    SUM(CASE WHEN x.tipo = 'DESPESA' AND x.conta = 1 AND x.pago_com_reserva = 0 AND x.fixo = 0
              AND x.ate_hoje = 1 THEN x.valor END) AS variaveis_ate_hoje,
    SUM(CASE WHEN x.tipo = 'ESTORNO' AND x.conta = 1 AND x.ate_hoje = 1 THEN x.valor END) AS estornos_ate_hoje,
    SUM(CASE WHEN x.tipo = 'APORTE_RESERVA' THEN x.valor END) AS aportes,
    SUM(CASE WHEN x.conta = 1 AND x.pago_com_reserva = 0 AND x.grupo = 'NECESSIDADES'
             THEN x.consumo END) AS necessidades,
    SUM(CASE WHEN x.conta = 1 AND x.pago_com_reserva = 0 AND x.grupo = 'DESEJOS'
             THEN x.consumo END) AS desejos,
    SUM(CASE WHEN x.conta = 1 AND x.pago_com_reserva = 0 AND x.grupo = 'POUPANCA_DIVIDAS'
             THEN x.consumo END) AS poupanca,
    SUM(CASE WHEN x.conta = 1 AND x.pago_com_reserva = 0 AND x.grupo IS NULL
             THEN x.consumo END) AS nao_classificado,
    SUM(CASE WHEN x.tipo = 'DESPESA' AND x.pago_com_reserva = 1 THEN x.valor END) AS retiradas
  FROM (
    SELECT l.competencia, l.tipo, l.valor, l.pago_com_reserva, r.titular, c.grupo_orcamento AS grupo,
           CASE WHEN r.titular = 1 OR :incluirTerceiros = 1 THEN 1 ELSE 0 END AS conta,
           CASE WHEN l.recorrencia_id IS NOT NULL OR l.parcelamento_id IS NOT NULL THEN 1 ELSE 0 END AS fixo,
           CASE WHEN l.data_lancamento BETWEEN TO_DATE(:inicioMes, 'YYYY-MM-DD') AND TO_DATE(:hoje, 'YYYY-MM-DD')
                THEN 1 ELSE 0 END AS ate_hoje,
           CASE l.tipo WHEN 'DESPESA' THEN l.valor WHEN 'ESTORNO' THEN -l.valor END AS consumo
    FROM lancamento l
    JOIN responsavel r ON r.id = l.responsavel_id AND r.usuario_id = :usuarioId
    LEFT JOIN categoria c ON c.id = l.categoria_id AND c.usuario_id = :usuarioId
    WHERE l.usuario_id = :usuarioId
      AND l.competencia BETWEEN TO_DATE(:de, 'YYYY-MM-DD') AND TO_DATE(:ate, 'YYYY-MM-DD')
  ) x
  GROUP BY TO_CHAR(x.competencia, 'YYYY-MM')`;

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
  const r = await cx.execute<LinhaTotais>(SQL_TOTAIS, {
    usuarioId,
    de: de.primeiroDia(),
    ate: ate.primeiroDia(),
    hoje: o.hoje,
    inicioMes: `${o.hoje.slice(0, 8)}01`,
    incluirTerceiros: o.incluirTerceiros ? 1 : 0,
  });
  return new Map((r.rows ?? []).map((t) => [t.COMP, paraTotais(t)]));
}

const paraTotais = (t: LinhaTotais | undefined): TotaisDaCompetencia => {
  const aportes = cent(t?.APORTES);
  return {
    receitas: cent(t?.RECEITAS),
    despesasFixas: cent(t?.DESPESAS_FIXAS),
    despesasVariaveis: cent(t?.DESPESAS_VARIAVEIS),
    estornos: cent(t?.ESTORNOS),
    variaveisAteHoje: cent(t?.VARIAVEIS_ATE_HOJE),
    estornosAteHoje: cent(t?.ESTORNOS_ATE_HOJE),
    aportes,
    porMeio: [],
    porResponsavel: [],
    porCategoria: [],
    consumoPorGrupo: {
      NECESSIDADES: cent(t?.NECESSIDADES),
      DESEJOS: cent(t?.DESEJOS),
      // RN-ORC-04: o aporte à reserva conta em POUPANCA_DIVIDAS.
      POUPANCA_DIVIDAS: cent(t?.POUPANCA) + aportes,
    },
    naoClassificado: cent(t?.NAO_CLASSIFICADO),
    fixosPendentes: 0,
    pendentesClassificacao: 0,
    retiradasReserva: cent(t?.RETIRADAS),
  };
};

const CONSUMO = `SUM(CASE l.tipo WHEN 'DESPESA' THEN l.valor ELSE -l.valor END)`;
const DA_COMPETENCIA = `l.usuario_id = :usuarioId AND l.competencia = TO_DATE(:comp, 'YYYY-MM-DD')
  AND l.tipo IN ('DESPESA', 'ESTORNO')`;

/** RN-MES-06: fatura prevista por meio, de todos os responsáveis, com reserva. */
const SQL_POR_MEIO = `
  SELECT m.id, m.nome, m.tipo, ${CONSUMO} AS total
  FROM lancamento l JOIN meio_pagamento m ON m.id = l.meio_pagamento_id AND m.usuario_id = :usuarioId
  WHERE ${DA_COMPETENCIA}
  GROUP BY m.id, m.nome, m.tipo
  ORDER BY total DESC, m.nome`;

/** RN-RES-03: por responsável e por categoria incluem as despesas pagas com a reserva. */
const SQL_POR_RESPONSAVEL = `
  SELECT r.id, r.nome, r.titular, ${CONSUMO} AS total
  FROM lancamento l JOIN responsavel r ON r.id = l.responsavel_id AND r.usuario_id = :usuarioId
  WHERE ${DA_COMPETENCIA}
  GROUP BY r.id, r.nome, r.titular
  ORDER BY total DESC, r.nome`;

const SQL_POR_CATEGORIA = `
  SELECT c.id, c.nome, ${CONSUMO} AS total
  FROM lancamento l LEFT JOIN categoria c ON c.id = l.categoria_id AND c.usuario_id = :usuarioId
  WHERE ${DA_COMPETENCIA}
  GROUP BY c.id, c.nome
  ORDER BY total DESC, c.nome NULLS LAST`;

/** HU-14 #1: fixos que cobrem a competência e ainda não foram gerados; RN-LAN-06: sem categoria, todos os meses. */
const SQL_PENDENCIAS = `
  SELECT
    (SELECT COUNT(*) FROM recorrencia rc
      WHERE rc.usuario_id = :usuarioId AND rc.ativa = 1
        AND rc.inicio_competencia <= TO_DATE(:comp, 'YYYY-MM-DD')
        AND (rc.fim_competencia IS NULL OR rc.fim_competencia >= TO_DATE(:comp, 'YYYY-MM-DD'))
        AND NOT EXISTS (SELECT 1 FROM lancamento l
                         WHERE l.usuario_id = :usuarioId AND l.recorrencia_id = rc.id
                           AND l.competencia = TO_DATE(:comp, 'YYYY-MM-DD'))) AS fixos_pendentes,
    (SELECT COUNT(*) FROM lancamento l
      WHERE l.usuario_id = :usuarioId AND l.categoria_id IS NULL) AS pendentes_classificacao
  FROM dual`;

/** Leitura agregada do `budget` (RNF-12): `usuario_id = :usuarioId` em toda tabela (RN-ISO-01). */
export class ConsultaResumoOracle implements ConsultaResumoMes {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  /** Primeira instrução da transação na UoW: preferências e as 5 consultas leem o mesmo retrato. */
  async iniciarRetrato(): Promise<void> {
    await this.cx.execute('SET TRANSACTION READ ONLY');
  }

  async agregar(c: Competencia, o: { hoje: DataCivil; incluirTerceiros: boolean }): Promise<AgregadosDoMes> {
    const base = { usuarioId: this.usuarioId, comp: c.primeiroDia() };
    const doMes = (await totaisPorCompetencia(this.cx, this.usuarioId, c, c, o)).get(c.toString());
    const { retiradasReserva: _, ...totais } = doMes ?? paraTotais(undefined);
    const meios = await this.cx.execute<{ ID: number; NOME: string; TIPO: TipoMeio; TOTAL: Decimal }>(
      SQL_POR_MEIO,
      base,
    );
    const resps = await this.cx.execute<{ ID: number; NOME: string; TITULAR: number; TOTAL: Decimal }>(
      SQL_POR_RESPONSAVEL,
      base,
    );
    const cats = await this.cx.execute<{ ID: number | null; NOME: string | null; TOTAL: Decimal }>(
      SQL_POR_CATEGORIA,
      base,
    );
    const pend = await this.cx.execute<{ FIXOS_PENDENTES: number; PENDENTES_CLASSIFICACAO: number }>(
      SQL_PENDENCIAS,
      base,
    );
    const p = pend.rows?.[0];
    return {
      ...totais,
      porMeio: (meios.rows ?? []).map(
        (m): TotalPorMeio => ({ id: m.ID, nome: m.NOME, tipo: m.TIPO, total: cent(m.TOTAL) }),
      ),
      porResponsavel: (resps.rows ?? []).map(
        (r): TotalPorResponsavel => ({
          id: r.ID,
          nome: r.NOME,
          titular: r.TITULAR === 1,
          total: cent(r.TOTAL),
        }),
      ),
      porCategoria: (cats.rows ?? []).map(
        (k): TotalPorCategoria => ({ id: k.ID, nome: k.NOME, total: cent(k.TOTAL) }),
      ),
      fixosPendentes: p?.FIXOS_PENDENTES ?? 0,
      pendentesClassificacao: p?.PENDENTES_CLASSIFICACAO ?? 0,
    };
  }
}
