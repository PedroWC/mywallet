import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import type { ConsultaMetricas, Metricas } from '../domain/metricas';

const FUSO = 'America/Campo_Grande';

/** Os `$2` meses civis que terminam no de `$1`, com o instante de início e o de fim (exclusivo). */
const MESES = `meses AS (
  SELECT to_char(m, 'YYYY-MM') AS mes,
         m AT TIME ZONE '${FUSO}' AS inicio,
         (m + interval '1 month') AT TIME ZONE '${FUSO}' AS fim
    FROM generate_series(
           date_trunc('month', $1::timestamptz AT TIME ZONE '${FUSO}') - make_interval(months => $2::integer - 1),
           date_trunc('month', $1::timestamptz AT TIME ZONE '${FUSO}'),
           interval '1 month') AS m)`;

/**
 * Ativou: 5 lançamentos nos primeiros 7 dias. Só conta linhas; valor e descrição não são lidos (D-11).
 * O `ORDER BY` mantém o plano no índice `ix_lanc_usuario_criado` mesmo com poucas contas de muito volume.
 */
export const SQL_CADASTROS_E_ATIVACAO = `
  WITH ${MESES}, contas AS (
    SELECT u.criado_em,
           u.criado_em > $1::timestamptz - interval '7 days' AS em_observacao,
           (SELECT count(*) FROM (
              SELECT 1 FROM lancamento l
               WHERE l.usuario_id = u.id AND l.criado_em < u.criado_em + interval '7 days'
               ORDER BY l.criado_em LIMIT 5) primeiros) = 5 AS ativou
      FROM usuario u
     WHERE u.papel = 'USER' AND u.criado_em >= (SELECT min(inicio) FROM meses) AND u.criado_em <= $1)
  SELECT meses.mes,
         count(c.criado_em)::int AS cadastros,
         count(*) FILTER (WHERE c.em_observacao)::int AS em_observacao,
         count(*) FILTER (WHERE NOT c.em_observacao)::int AS observadas,
         count(*) FILTER (WHERE NOT c.em_observacao AND c.ativou)::int AS ativadas
    FROM meses LEFT JOIN contas c ON c.criado_em >= meses.inicio AND c.criado_em < meses.fim
   GROUP BY meses.mes ORDER BY meses.mes`;

/**
 * Pagar outro plano durante o teste apaga `gratis_ate`: nesse caso o teste terminou no pagamento. Cortesia dada
 * depois do teste reaproveita `gratis_ate`, então essa conta fica fora. Teste terminado há menos de 7 dias ainda pode
 * converter: fica em observação, mesmo se já pagou, como na ativação.
 */
const SQL_CONVERSAO = `
  WITH ${MESES}, pagamentos AS (
    SELECT a.usuario_id, a.gratis_ate, min(c.pago_em) AS primeiro
      FROM assinatura a
      JOIN usuario u ON u.id = a.usuario_id AND u.papel = 'USER'
      LEFT JOIN cobranca c ON c.usuario_id = a.usuario_id AND c.status = 'PAGA' AND c.pago_em >= a.teste_usado_em
     WHERE a.teste_usado_em IS NOT NULL AND a.origem <> 'CORTESIA'
     GROUP BY a.usuario_id, a.gratis_ate),
  fins AS (SELECT usuario_id, primeiro, COALESCE(gratis_ate, primeiro) AS fim FROM pagamentos),
  testes AS (SELECT *, fim > $1::timestamptz - interval '7 days' AS em_observacao FROM fins)
  SELECT meses.mes,
         count(*) FILTER (WHERE t.em_observacao)::int AS em_observacao,
         count(*) FILTER (WHERE NOT t.em_observacao)::int AS terminados,
         count(*) FILTER (WHERE NOT t.em_observacao AND t.primeiro <= t.fim + interval '7 days')::int AS convertidos
    FROM meses LEFT JOIN testes t ON t.fim >= meses.inicio AND t.fim < meses.fim AND t.fim <= $1
   GROUP BY meses.mes ORDER BY meses.mes`;

/**
 * Uma vez por conta: no mês em que cancelou a renovação ou, sem isso, no mês em que o período pago venceu. Pagar de
 * novo limpa os dois (RN-COB-03), e a conta deixa de contar.
 */
const SQL_CANCELAMENTOS = `
  WITH ${MESES}, saidas AS (
    SELECT COALESCE(a.renovacao_cancelada_em, a.pago_ate) AS em
      FROM assinatura a JOIN usuario u ON u.id = a.usuario_id AND u.papel = 'USER')
  SELECT meses.mes, count(s.em)::int AS total
    FROM meses LEFT JOIN saidas s ON s.em >= meses.inicio AND s.em < meses.fim AND s.em <= $1
   GROUP BY meses.mes ORDER BY meses.mes`;

/** Cobrança sem dono é de conta excluída e continua no recebido (RN-MET-04). */
const SQL_RECEBIDO = `
  WITH ${MESES}, pagas AS (
    SELECT c.valor, c.pago_em FROM cobranca c LEFT JOIN usuario u ON u.id = c.usuario_id
     WHERE c.status = 'PAGA' AND (u.id IS NULL OR u.papel = 'USER')
       AND c.pago_em >= (SELECT min(inicio) FROM meses) AND c.pago_em <= $1)
  SELECT meses.mes, (COALESCE(sum(p.valor), 0) * 100)::bigint AS centavos
    FROM meses LEFT JOIN pagas p ON p.pago_em >= meses.inicio AND p.pago_em < meses.fim
   GROUP BY meses.mes ORDER BY meses.mes`;

const SQL_PAGANTES = `
  SELECT count(*)::int AS pagantes,
         (COALESCE(sum(c.valor) FILTER (WHERE a.renovacao_cancelada_em IS NULL), 0) * 100)::bigint AS centavos
    FROM assinatura a
    JOIN usuario u ON u.id = a.usuario_id AND u.papel = 'USER'
    LEFT JOIN LATERAL (
      SELECT valor FROM cobranca WHERE usuario_id = a.usuario_id AND status = 'PAGA'
       ORDER BY pago_em DESC, id DESC LIMIT 1) c ON true
   WHERE a.pago_ate > $1`;

/** T2-O8 (D3): só contagens e valores do serviço; nome, e-mail e id nunca saem daqui (RN-MET-01, RN-MET-02). */
export class MetricasConsultaPostgres implements ConsultaMetricas {
  constructor(private readonly cx: Conexao) {}

  async consultar({ agora, meses }: { agora: Date; meses: number }): Promise<Metricas> {
    // Toda consulta por mês devolve os mesmos meses, na mesma ordem.
    const cadastros = await consultar<{
      mes: string;
      cadastros: number;
      em_observacao: number;
      observadas: number;
      ativadas: number;
    }>(this.cx, SQL_CADASTROS_E_ATIVACAO, [agora, meses]);
    const testes = await consultar<{ em_observacao: number; terminados: number; convertidos: number }>(
      this.cx,
      SQL_CONVERSAO,
      [agora, meses],
    );
    const cancelamentos = await consultar<{ total: number }>(this.cx, SQL_CANCELAMENTOS, [agora, meses]);
    const recebido = await consultar<{ centavos: number }>(this.cx, SQL_RECEBIDO, [agora, meses]);
    const [hoje] = await consultar<{ pagantes: number; centavos: number }>(this.cx, SQL_PAGANTES, [agora]);
    return {
      geradoEm: agora,
      pagantesHoje: hoje?.pagantes ?? 0,
      receitaRecorrenteCentavos: hoje?.centavos ?? 0,
      meses: cadastros.map((c, i) => ({
        mes: c.mes,
        parcial: i === cadastros.length - 1,
        cadastros: c.cadastros,
        ativacao: { total: c.ativadas, de: c.observadas, emObservacao: c.em_observacao },
        conversaoDoTeste: {
          total: testes[i]?.convertidos ?? 0,
          de: testes[i]?.terminados ?? 0,
          emObservacao: testes[i]?.em_observacao ?? 0,
        },
        cancelamentos: cancelamentos[i]?.total ?? 0,
        recebidoCentavos: recebido[i]?.centavos ?? 0,
      })),
    };
  }
}
