import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import type { ConsultaPainel, PainelOperacional } from '../domain/repositorios';

const FUSO = 'America/Campo_Grande';
const LIMITE_GRUPOS = 20;

/** Dias de negócio dos últimos 30, terminando no dia de `$1` (fuso de Campo Grande). */
const DIAS = `SELECT to_char(d, 'YYYY-MM-DD') AS dia
    FROM generate_series(($1::timestamptz AT TIME ZONE '${FUSO}')::date - 29,
                         ($1::timestamptz AT TIME ZONE '${FUSO}')::date, interval '1 day') AS d`;

const INICIO_30_DIAS = `((($1::timestamptz AT TIME ZONE '${FUSO}')::date - 29)::timestamp AT TIME ZONE '${FUSO}')`;

/**
 * T2-O7 CA-I03: pagamentos que precisam do admin. Aviso ou pedido ao gateway sem sucesso há mais de 1 h, e o que
 * chegou nos últimos 7 dias e não pôde ser aplicado. `UNION` conta uma vez o mesmo pagamento.
 */
const PAGAMENTOS_FALHANDO = `
  SELECT recurso_id FROM evento_gateway
   WHERE (status = 'FALHOU' AND criado_em < $1::timestamptz - interval '1 hour')
      OR (status = 'PROCESSADO' AND erro IS NOT NULL AND criado_em > $1::timestamptz - interval '7 days')
  UNION SELECT alvo FROM tarefa_gateway
   WHERE concluida_em IS NULL AND erro IS NOT NULL AND criado_em < $1::timestamptz - interval '1 hour'
  UNION SELECT gateway_pagamento_id FROM cobranca
   WHERE divergencia IS NOT NULL AND divergencia <> 'ASSINATURA_ENCERRADA' AND status <> 'PAGA'
     AND criado_em > $1::timestamptz - interval '7 days'`;

/**
 * Somente agregados. As tabelas de importação e de erro entram por contagem; nome de arquivo,
 * dono, valor e descrição nunca saem daqui (D-04).
 */
export class PainelConsultaPostgres implements ConsultaPainel {
  constructor(private readonly cx: Conexao) {}

  async consultar(p: { agora: Date; dia: string | null }): Promise<PainelOperacional> {
    const agora = p.agora;
    const [usuarios] = await consultar<{ ativos: number; bloqueados: number; administradores: number }>(
      this.cx,
      `SELECT count(*) FILTER (WHERE status = 'ATIVO')::int AS ativos,
              count(*) FILTER (WHERE status = 'BLOQUEADO')::int AS bloqueados,
              count(*) FILTER (WHERE papel = 'ADMIN' AND status = 'ATIVO')::int AS administradores
         FROM usuario`,
      [],
    );
    const [convites] = await consultar<{ pendentes: number; expirados: number }>(
      this.cx,
      `SELECT count(*) FILTER (WHERE expira_em > $1)::int AS pendentes,
              count(*) FILTER (WHERE expira_em <= $1)::int AS expirados
         FROM convite WHERE usado_em IS NULL AND revogado_em IS NULL`,
      [agora],
    );
    const importacoes = await consultar<{ dia: string; concluidas: number; falhas: number }>(
      this.cx,
      `WITH dias AS (${DIAS})
       SELECT dias.dia,
              count(i.id) FILTER (WHERE i.status = 'CONCLUIDA')::int AS concluidas,
              count(i.id) FILTER (WHERE i.status = 'FALHA')::int AS falhas
         FROM dias LEFT JOIN importacao i
           ON to_char(i.criado_em AT TIME ZONE '${FUSO}', 'YYYY-MM-DD') = dias.dia
        GROUP BY dias.dia ORDER BY dias.dia`,
      [agora],
    );
    const erros = await consultar<{ dia: string; total: number }>(
      this.cx,
      `WITH dias AS (${DIAS})
       SELECT dias.dia, count(e.id)::int AS total
         FROM dias LEFT JOIN erro_cliente e
           ON to_char(e.criado_em AT TIME ZONE '${FUSO}', 'YYYY-MM-DD') = dias.dia
        GROUP BY dias.dia ORDER BY dias.dia`,
      [agora],
    );
    const grupos = await consultar<{
      mensagem: string;
      origem: string;
      rota: string | null;
      total: number;
      ultimo_em: Date;
    }>(
      this.cx,
      `SELECT mensagem, origem, rota, count(*)::int AS total, max(criado_em) AS ultimo_em
         FROM erro_cliente
        WHERE criado_em >= ${INICIO_30_DIAS}
          AND ($2::text IS NULL OR to_char(criado_em AT TIME ZONE '${FUSO}', 'YYYY-MM-DD') = $2)
        GROUP BY mensagem, origem, rota
        ORDER BY count(*) DESC, max(criado_em) DESC
        LIMIT ${LIMITE_GRUPOS}`,
      [agora, p.dia],
    );
    const [recentes] = await consultar<{
      erros24: number;
      falhas7: number;
      email24: number;
      pagamentos: number;
    }>(
      this.cx,
      `SELECT (SELECT count(*) FROM erro_cliente WHERE criado_em > $1::timestamptz - interval '24 hours')::int AS erros24,
              (SELECT count(*) FROM importacao
                WHERE status = 'FALHA' AND criado_em > $1::timestamptz - interval '7 days')::int AS falhas7,
              (SELECT count(*) FROM envio_email
                WHERE status = 'FALHOU' AND criado_em > $1::timestamptz - interval '24 hours')::int AS email24,
              (SELECT count(*) FROM (${PAGAMENTOS_FALHANDO}) p)::int AS pagamentos`,
      [agora],
    );
    return {
      usuarios: usuarios ?? { ativos: 0, bloqueados: 0, administradores: 0 },
      convites: convites ?? { pendentes: 0, expirados: 0 },
      importacoes,
      erros,
      grupos: grupos.map((g) => ({
        mensagem: g.mensagem,
        origem: g.origem,
        rota: g.rota,
        total: g.total,
        ultimoEm: g.ultimo_em,
      })),
      errosUltimas24h: recentes?.erros24 ?? 0,
      importacoesFalhas7d: recentes?.falhas7 ?? 0,
      emailFalhas24h: recentes?.email24 ?? 0,
      pagamentosFalhando: recentes?.pagamentos ?? 0,
    };
  }
}
