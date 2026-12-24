import type { Conexao } from '../../../infra/postgres/conexao';
import { contarUso, lerSituacaoDeCota } from '../../../infra/postgres/guarda-de-cota-postgres';
import { consultar, executar } from '../../../infra/postgres/linhas';
import {
  deDecimal,
  type Funcionalidades,
  type Limites,
  lerFuncionalidades,
  lerLimites,
  type OrigemDaAssinatura,
  paraDecimal,
  type SituacaoDeCota,
  type StatusAssinatura,
} from '../../../shared-kernel';
import type { Assinatura, AssinaturaComPlano, DadosDoPlano, Plano, UsoDeCota } from '../domain/plano';
import type { RepositorioPlanos } from '../domain/repositorios';

type LinhaPlano = {
  id: number;
  codigo: string;
  nome: string;
  ativo: boolean;
  padrao: boolean;
  limites: Limites;
  funcionalidades: Funcionalidades;
  preco_mensal: string | null;
  atualizado_em: Date;
};

type LinhaAssinatura = {
  usuario_id: number;
  plano_id: number;
  status: StatusAssinatura;
  limites_extra: Limites;
  fim_em: Date | null;
  plano_apos_fim_id: number | null;
  origem: OrigemDaAssinatura;
  gratis_ate: Date | null;
  pago_ate: Date | null;
  renovacao_cancelada_em: Date | null;
  motivo: string | null;
};

const paraPlano = (l: LinhaPlano): Plano => ({
  id: l.id,
  codigo: l.codigo,
  nome: l.nome,
  ativo: l.ativo,
  padrao: l.padrao,
  limites: lerLimites(l.limites),
  funcionalidades: lerFuncionalidades(l.funcionalidades),
  precoMensal: l.preco_mensal === null ? null : deDecimal(l.preco_mensal),
  atualizadoEm: l.atualizado_em,
});

const paraAssinatura = (l: LinhaAssinatura): Assinatura => ({
  usuarioId: l.usuario_id,
  planoId: l.plano_id,
  status: l.status,
  limitesExtra: lerLimites(l.limites_extra),
  fimEm: l.fim_em,
  planoAposFimId: l.plano_apos_fim_id,
  origem: l.origem,
  gratisAte: l.gratis_ate,
  pagoAte: l.pago_ate,
  renovacaoCanceladaEm: l.renovacao_cancelada_em,
  motivo: l.motivo,
});

const SEM_USO: UsoDeCota = {
  lancamentosPorMes: 0,
  faturasPorMes: 0,
  meiosPagamento: 0,
  responsaveis: 0,
  veiculos: 0,
  recorrencias: 0,
  etiquetas: 0,
  tokensApi: 0,
};

const MES = `(date_trunc('month', now() AT TIME ZONE 'America/Campo_Grande') AT TIME ZONE 'America/Campo_Grande')`;

/** Uma consulta agrupada por tabela, só contagens (D-11): nunca lê valor, descrição nem categoria. */
const USO_DE_TODOS: readonly { recurso: keyof UsoDeCota; sql: string }[] = [
  {
    recurso: 'lancamentosPorMes',
    sql: `SELECT usuario_id, count(*)::int AS n FROM lancamento WHERE criado_em >= ${MES} GROUP BY usuario_id`,
  },
  {
    recurso: 'faturasPorMes',
    sql: `SELECT usuario_id, count(*)::int AS n FROM fatura WHERE importada_em >= ${MES} GROUP BY usuario_id`,
  },
  {
    recurso: 'meiosPagamento',
    sql: 'SELECT usuario_id, count(*)::int AS n FROM meio_pagamento GROUP BY usuario_id',
  },
  {
    recurso: 'responsaveis',
    sql: 'SELECT usuario_id, count(*)::int AS n FROM responsavel GROUP BY usuario_id',
  },
  { recurso: 'veiculos', sql: 'SELECT usuario_id, count(*)::int AS n FROM veiculo GROUP BY usuario_id' },
  {
    recurso: 'recorrencias',
    sql: 'SELECT usuario_id, count(*)::int AS n FROM recorrencia GROUP BY usuario_id',
  },
  { recurso: 'etiquetas', sql: 'SELECT usuario_id, count(*)::int AS n FROM etiqueta GROUP BY usuario_id' },
  {
    recurso: 'tokensApi',
    sql: `SELECT usuario_id, count(*)::int AS n FROM token_api
           WHERE revogado_em IS NULL AND expira_em > now() GROUP BY usuario_id`,
  },
];

/** Chave do advisory lock do catálogo de planos (a da guarda de cota é outra: 7219002). */
const TRAVA_DO_CATALOGO = 7_219_003;

const COLUNAS_PLANO =
  'id, codigo, nome, ativo, padrao, limites, funcionalidades, preco_mensal, atualizado_em';

const COLUNAS_ASSINATURA = `usuario_id, plano_id, status, limites_extra, fim_em, plano_apos_fim_id,
  origem, gratis_ate, pago_ate, renovacao_cancelada_em, motivo`;

export class PlanoRepositorioPostgres implements RepositorioPlanos {
  constructor(private readonly cx: Conexao) {}

  async listar(): Promise<Plano[]> {
    const linhas = await consultar<LinhaPlano>(this.cx, `SELECT ${COLUNAS_PLANO} FROM plano ORDER BY id`);
    return linhas.map(paraPlano);
  }

  async buscarPorId(id: number): Promise<Plano | null> {
    const [l] = await consultar<LinhaPlano>(this.cx, `SELECT ${COLUNAS_PLANO} FROM plano WHERE id = $1`, [
      id,
    ]);
    return l ? paraPlano(l) : null;
  }

  async atualizar(id: number, d: DadosDoPlano, agora: Date): Promise<void> {
    // Serializa a troca do plano padrão entre admins (ux_plano_padrao viraria 500 na corrida).
    await executar(this.cx, 'SELECT pg_advisory_xact_lock($1)', [TRAVA_DO_CATALOGO]);
    if (d.padrao) await executar(this.cx, 'UPDATE plano SET padrao = false WHERE padrao AND id <> $1', [id]);
    await executar(
      this.cx,
      `UPDATE plano SET nome = $2, ativo = $3, padrao = $4, limites = $5::jsonb, atualizado_em = $6,
              funcionalidades = $7::jsonb, preco_mensal = $8
        WHERE id = $1`,
      [
        id,
        d.nome,
        d.ativo,
        d.padrao,
        JSON.stringify(d.limites),
        agora,
        JSON.stringify(d.funcionalidades),
        d.precoMensal === null ? null : paraDecimal(d.precoMensal),
      ],
    );
  }

  async buscarAssinatura(usuarioId: number): Promise<Assinatura | null> {
    const [l] = await consultar<LinhaAssinatura>(
      this.cx,
      `SELECT ${COLUNAS_ASSINATURA} FROM assinatura WHERE usuario_id = $1`,
      [usuarioId],
    );
    return l ? paraAssinatura(l) : null;
  }

  async buscarAssinaturaParaAtualizar(usuarioId: number): Promise<Assinatura | null> {
    const [l] = await consultar<LinhaAssinatura>(
      this.cx,
      `SELECT ${COLUNAS_ASSINATURA} FROM assinatura WHERE usuario_id = $1 FOR UPDATE`,
      [usuarioId],
    );
    return l ? paraAssinatura(l) : null;
  }

  async atualizarAssinatura(
    usuarioId: number,
    d: {
      planoId: number;
      status: string;
      limitesExtra: Limites;
      fimEm: Date | null;
      planoAposFimId: number | null;
      origem: OrigemDaAssinatura;
      gratisAte: Date | null;
      motivo: string;
    },
    agora: Date,
  ): Promise<void> {
    await executar(
      this.cx,
      // Upsert: conta criada antes da migração ou fora do caso de uso ainda não tem linha (RN-PLA-01).
      `INSERT INTO assinatura (usuario_id, plano_id, status, limites_extra, fim_em, plano_apos_fim_id, motivo,
                               atualizado_em, origem, gratis_ate)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (usuario_id) DO UPDATE
          SET plano_id = EXCLUDED.plano_id, status = EXCLUDED.status, limites_extra = EXCLUDED.limites_extra,
              fim_em = EXCLUDED.fim_em, plano_apos_fim_id = EXCLUDED.plano_apos_fim_id,
              motivo = EXCLUDED.motivo, atualizado_em = EXCLUDED.atualizado_em,
              origem = EXCLUDED.origem, gratis_ate = EXCLUDED.gratis_ate`,
      [
        usuarioId,
        d.planoId,
        d.status,
        JSON.stringify(d.limitesExtra),
        d.fimEm,
        d.planoAposFimId,
        d.motivo,
        agora,
        d.origem,
        d.gratisAte,
      ],
    );
  }

  situacao(usuarioId: number, agora: Date): Promise<SituacaoDeCota> {
    return lerSituacaoDeCota(this.cx, usuarioId, agora);
  }

  async usoDoUsuario(usuarioId: number): Promise<UsoDeCota> {
    const uso = { ...SEM_USO };
    for (const recurso of Object.keys(uso) as (keyof UsoDeCota)[]) {
      uso[recurso] = await contarUso(this.cx, usuarioId, recurso);
    }
    return uso;
  }

  async usoDeTodos(): Promise<Map<number, UsoDeCota>> {
    const porUsuario = new Map<number, UsoDeCota>();
    for (const { recurso, sql } of USO_DE_TODOS) {
      for (const l of await consultar<{ usuario_id: number; n: number }>(this.cx, sql)) {
        const uso = porUsuario.get(l.usuario_id) ?? { ...SEM_USO };
        uso[recurso] = l.n;
        porUsuario.set(l.usuario_id, uso);
      }
    }
    return porUsuario;
  }

  async assinaturasDeTodos(): Promise<Map<number, AssinaturaComPlano>> {
    const linhas = await consultar<
      LinhaAssinatura & {
        plano_codigo: string;
        plano_nome: string;
        codigo_fim: string | null;
        nome_fim: string | null;
      }
    >(
      this.cx,
      `SELECT a.usuario_id, a.plano_id, a.status, a.limites_extra, a.fim_em, a.plano_apos_fim_id, a.origem,
              a.gratis_ate, a.pago_ate, a.renovacao_cancelada_em, a.motivo,
              p.codigo AS plano_codigo, p.nome AS plano_nome, pf.codigo AS codigo_fim, pf.nome AS nome_fim
         FROM assinatura a JOIN plano p ON p.id = a.plano_id
         LEFT JOIN plano pf ON pf.id = a.plano_apos_fim_id`,
    );
    return new Map(
      linhas.map((l) => [
        l.usuario_id,
        {
          ...paraAssinatura(l),
          planoCodigo: l.plano_codigo,
          planoNome: l.plano_nome,
          planoAposFim:
            l.plano_apos_fim_id === null
              ? null
              : { id: l.plano_apos_fim_id, codigo: l.codigo_fim ?? '', nome: l.nome_fim ?? '' },
        },
      ]),
    );
  }
}
