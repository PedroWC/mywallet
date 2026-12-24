import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar, type Parametro } from '../../../infra/postgres/linhas';
import { deDecimal, paraDecimal } from '../../../shared-kernel';
import type { Cobranca, Divergencia, MeioDeCobranca, StatusDaCobranca } from '../domain/cobranca';
import type { Periodo } from '../domain/periodo';
import type {
  CobrancaComUsuario,
  FiltroDeCobrancas,
  MudancaDaCobranca,
  NovaCobranca,
  RepositorioCobrancas,
} from '../domain/repositorios';

type Linha = {
  id: number;
  referencia: string;
  usuario_id: number | null;
  plano_id: number;
  plano_nome: string;
  assinatura_gateway_id: number | null;
  valor: string;
  meio: MeioDeCobranca;
  status: StatusDaCobranca;
  pago_em: Date | null;
  periodo_inicio: Date | null;
  periodo_fim: Date | null;
  carencia_dias: number | null;
  tolerancia_dias: number | null;
  inicio_minimo: Date | null;
  gateway_pagamento_id: string | null;
  versao_gateway: Date | null;
  link: string | null;
  expira_em: Date | null;
  divergencia: Divergencia | null;
  observacao: string | null;
  criado_em: Date;
};

const COLUNAS = `c.id, c.referencia, c.usuario_id, c.plano_id, p.nome AS plano_nome, c.assinatura_gateway_id, c.valor,
  c.meio, c.status, c.pago_em, c.periodo_inicio, c.periodo_fim, c.carencia_dias, c.tolerancia_dias, c.inicio_minimo,
  c.gateway_pagamento_id, c.versao_gateway, c.link, c.expira_em, c.divergencia, c.observacao, c.criado_em`;
const ORIGEM = 'cobranca c JOIN plano p ON p.id = c.plano_id';

const paraCobranca = (l: Linha): Cobranca => ({
  id: l.id,
  referencia: l.referencia,
  usuarioId: l.usuario_id,
  planoId: l.plano_id,
  planoNome: l.plano_nome,
  assinaturaGatewayId: l.assinatura_gateway_id,
  valor: deDecimal(l.valor),
  meio: l.meio,
  status: l.status,
  pagoEm: l.pago_em,
  periodoInicio: l.periodo_inicio,
  periodoFim: l.periodo_fim,
  carenciaDias: l.carencia_dias,
  toleranciaDias: l.tolerancia_dias,
  inicioMinimo: l.inicio_minimo,
  gatewayPagamentoId: l.gateway_pagamento_id,
  versaoGateway: l.versao_gateway,
  link: l.link,
  expiraEm: l.expira_em,
  divergencia: l.divergencia,
  observacao: l.observacao,
  criadoEm: l.criado_em,
});

const COLUNA_DA_MUDANCA: Record<keyof MudancaDaCobranca, string> = {
  status: 'status',
  pagoEm: 'pago_em',
  carenciaDias: 'carencia_dias',
  toleranciaDias: 'tolerancia_dias',
  inicioMinimo: 'inicio_minimo',
  gatewayPagamentoId: 'gateway_pagamento_id',
  versaoGateway: 'versao_gateway',
  link: 'link',
  divergencia: 'divergencia',
};

/** Monta `SET a = $2, b = $3` só com nomes de coluna do mapa fixo; os valores vão como parâmetro. */
export function montarSet<M extends object>(
  colunas: Record<keyof M, string>,
  mudanca: M,
): { set: string; valores: Parametro[] } {
  const pares = (Object.keys(mudanca) as (keyof M)[]).filter((k) => mudanca[k] !== undefined);
  return {
    set: pares.map((k, i) => `${colunas[k]} = $${i + 2}`).join(', '),
    valores: pares.map((k) => mudanca[k] as Parametro),
  };
}

export class CobrancaRepositorioPostgres implements RepositorioCobrancas {
  constructor(private readonly cx: Conexao) {}

  async criar(d: NovaCobranca, agora: Date): Promise<number | null> {
    const [l] = await consultar<{ id: number }>(
      this.cx,
      `INSERT INTO cobranca (referencia, usuario_id, plano_id, valor, meio, assinatura_gateway_id, expira_em,
                             registrado_por, observacao, criado_em, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (referencia) DO NOTHING RETURNING id`,
      [
        d.referencia,
        d.usuarioId,
        d.planoId,
        paraDecimal(d.valor),
        d.meio,
        d.assinaturaGatewayId ?? null,
        d.expiraEm ?? null,
        d.registradoPor ?? null,
        d.observacao ?? null,
        agora,
        d.status ?? 'PENDENTE',
      ],
    );
    return l?.id ?? null;
  }

  async mudar(id: number, m: MudancaDaCobranca): Promise<void> {
    const { set, valores } = montarSet(COLUNA_DA_MUDANCA, m);
    if (set !== '') await executar(this.cx, `UPDATE cobranca SET ${set} WHERE id = $1`, [id, ...valores]);
  }

  async gravarPeriodos(periodos: readonly Periodo[]): Promise<void> {
    for (const p of periodos) {
      await executar(
        this.cx,
        `UPDATE cobranca SET periodo_inicio = $2, periodo_fim = $3
          WHERE id = $1 AND (periodo_inicio, periodo_fim) IS DISTINCT FROM ($2::timestamptz, $3::timestamptz)`,
        [p.cobrancaId, p.inicio, p.fim],
      );
    }
  }

  porId(id: number): Promise<Cobranca | null> {
    return this.uma('c.id = $1', id);
  }

  porIdParaAtualizar(id: number): Promise<Cobranca | null> {
    return this.uma('c.id = $1 FOR UPDATE OF c', id);
  }

  porReferencia(referencia: string): Promise<Cobranca | null> {
    return this.uma('c.referencia = $1', referencia);
  }

  porPagamento(gatewayPagamentoId: string): Promise<Cobranca | null> {
    return this.uma('c.gateway_pagamento_id = $1', gatewayPagamentoId);
  }

  jaPagasDoUsuario(usuarioId: number): Promise<Cobranca[]> {
    return this.varias('c.usuario_id = $1 AND c.pago_em IS NOT NULL ORDER BY c.pago_em, c.id', [usuarioId]);
  }

  pixPendente(usuarioId: number): Promise<Cobranca | null> {
    return this.uma("c.usuario_id = $1 AND c.meio = 'PIX' AND c.status = 'PENDENTE'", usuarioId);
  }

  async expirarPixPendente(usuarioId: number, vencidoAte: Date | null): Promise<void> {
    await executar(
      this.cx,
      `UPDATE cobranca SET status = 'EXPIRADA'
        WHERE usuario_id = $1 AND meio = 'PIX' AND status = 'PENDENTE'
          AND ($2::timestamptz IS NULL OR expira_em <= $2)`,
      [usuarioId, vencidoAte],
    );
  }

  async listar(f: FiltroDeCobrancas): Promise<CobrancaComUsuario[]> {
    const linhas = await consultar<Linha & { usuario_nome: string | null }>(
      this.cx,
      `SELECT ${COLUNAS}, u.nome AS usuario_nome
         FROM ${ORIGEM} LEFT JOIN usuario u ON u.id = c.usuario_id
        WHERE ($1::int IS NULL OR c.usuario_id = $1) AND ($2::text IS NULL OR c.status = $2)
          AND ($3::int IS NULL OR c.id < $3)
        ORDER BY c.id DESC LIMIT $4`,
      [f.usuarioId ?? null, f.status ?? null, f.antesDe ?? null, f.limite],
    );
    return linhas.map((l) => ({ ...paraCobranca(l), usuarioNome: l.usuario_nome }));
  }

  pixAConferir(agora: Date): Promise<Cobranca[]> {
    return this.varias(
      `c.meio = 'PIX' AND c.status IN ('PENDENTE', 'EXPIRADA') AND c.criado_em > $1::timestamptz - interval '4 days'
        ORDER BY c.id`,
      [agora],
    );
  }

  async desvincular(usuarioId: number): Promise<void> {
    await executar(
      this.cx,
      `UPDATE cobranca
          SET usuario_id = NULL, observacao = NULL, link = NULL,
              status = CASE WHEN status = 'PENDENTE' THEN 'EXPIRADA' ELSE status END
        WHERE usuario_id = $1`,
      [usuarioId],
    );
  }

  private async uma(condicao: string, valor: Parametro): Promise<Cobranca | null> {
    return (await this.varias(condicao, [valor]))[0] ?? null;
  }

  private async varias(condicao: string, valores: Parametro[]): Promise<Cobranca[]> {
    const linhas = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM ${ORIGEM} WHERE ${condicao}`,
      valores,
    );
    return linhas.map(paraCobranca);
  }
}
