import type { GuardaDeCota } from '../../application/cota';
import {
  contaSomenteLeitura,
  cotaExcedida,
  FUSO_PADRAO,
  type Funcionalidade,
  type Funcionalidades,
  falha,
  funcionalidadeNaoIncluida,
  type Limites,
  lerFuncionalidades,
  lerLimites,
  limitesEfetivos,
  type OrigemDaAssinatura,
  ok,
  type PrazoGravado,
  prazoEfetivo,
  type RecursoLimitado,
  type Relogio,
  type Result,
  type SituacaoDeCota,
  type StatusAssinatura,
} from '../../shared-kernel';
import type { Conexao } from './conexao';
import { consultar } from './linhas';

type LinhaAssinatura = {
  status: StatusAssinatura;
  limites_extra: Limites;
  fim_em: Date | null;
  origem: OrigemDaAssinatura;
  pago_ate: Date | null;
  renovacao_cancelada_em: Date | null;
  codigo: string;
  nome: string;
  limites: Limites;
  funcionalidades: Funcionalidades;
  codigo_fim: string | null;
  nome_fim: string | null;
  limites_fim: Limites | null;
  funcionalidades_fim: Funcionalidades | null;
};

/**
 * Início do mês civil de Campo Grande, no relógio do banco: `criado_em` também vem de `now()`, então
 * a janela e o dado nunca discordam (mesmo com o relógio da aplicação fixo nos testes).
 */
const INICIO_DO_MES = `(date_trunc('month', now() AT TIME ZONE '${FUSO_PADRAO}') AT TIME ZONE '${FUSO_PADRAO}')`;

/** Uma consulta de contagem por recurso, sempre filtrada por `usuario_id` (RN-ISO-01). */
const CONTAGEM: Record<Exclude<RecursoLimitado, 'mesesDeHistorico'>, string> = {
  lancamentosPorMes: `SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = $1 AND criado_em >= ${INICIO_DO_MES}`,
  faturasPorMes: `SELECT count(*)::int AS n FROM fatura WHERE usuario_id = $1 AND importada_em >= ${INICIO_DO_MES}`,
  meiosPagamento: 'SELECT count(*)::int AS n FROM meio_pagamento WHERE usuario_id = $1',
  responsaveis: 'SELECT count(*)::int AS n FROM responsavel WHERE usuario_id = $1',
  veiculos: 'SELECT count(*)::int AS n FROM veiculo WHERE usuario_id = $1',
  recorrencias: 'SELECT count(*)::int AS n FROM recorrencia WHERE usuario_id = $1',
  etiquetas: 'SELECT count(*)::int AS n FROM etiqueta WHERE usuario_id = $1',
  tokensApi:
    'SELECT count(*)::int AS n FROM token_api WHERE usuario_id = $1 AND revogado_em IS NULL AND expira_em > now()',
};

export async function contarUso(
  cx: Conexao,
  usuarioId: number,
  recurso: Exclude<RecursoLimitado, 'mesesDeHistorico'>,
): Promise<number> {
  const [linha] = await consultar<{ n: number }>(cx, CONTAGEM[recurso], [usuarioId]);
  return linha?.n ?? 0;
}

const SEM_PRAZO: PrazoGravado = {
  origem: 'PADRAO',
  fimEm: null,
  pagoAte: null,
  renovacaoCanceladaEm: null,
  temVolta: false,
};

/**
 * Situação do usuário: plano efetivo (cortesia vencida volta ao plano de antes, calculado na leitura,
 * decisão 11), status e limites já somados à cota extra. Sem assinatura vale o plano padrão (RN-PLA-01).
 */
export async function lerSituacaoDeCota(
  cx: Conexao,
  usuarioId: number,
  agora: Date,
): Promise<SituacaoDeCota> {
  const [a] = await consultar<LinhaAssinatura>(
    cx,
    `SELECT a.status, a.limites_extra, a.fim_em, a.origem, a.pago_ate, a.renovacao_cancelada_em,
            p.codigo, p.nome, p.limites, p.funcionalidades,
            pf.codigo AS codigo_fim, pf.nome AS nome_fim, pf.limites AS limites_fim,
            pf.funcionalidades AS funcionalidades_fim
       FROM assinatura a
       JOIN plano p ON p.id = a.plano_id
       LEFT JOIN plano pf ON pf.id = a.plano_apos_fim_id
      WHERE a.usuario_id = $1`,
    [usuarioId],
  );
  if (!a) {
    const [padrao] = await consultar<{
      codigo: string;
      nome: string;
      limites: Limites;
      funcionalidades: Funcionalidades;
    }>(cx, 'SELECT codigo, nome, limites, funcionalidades FROM plano WHERE padrao');
    return {
      planoCodigo: padrao?.codigo ?? 'FUNDADOR',
      planoNome: padrao?.nome ?? 'Fundador',
      prazo: prazoEfetivo(SEM_PRAZO, agora),
      status: 'ATIVA',
      limites: lerLimites(padrao?.limites),
      funcionalidades: lerFuncionalidades(padrao?.funcionalidades),
    };
  }
  const prazo = prazoEfetivo(
    {
      origem: a.origem,
      fimEm: a.fim_em,
      pagoAte: a.pago_ate,
      renovacaoCanceladaEm: a.renovacao_cancelada_em,
      temVolta: a.codigo_fim !== null,
    },
    agora,
  );
  const { venceu } = prazo;
  const codigo = venceu ? (a.codigo_fim as string) : a.codigo;
  const limitesDoPlano = lerLimites(venceu ? a.limites_fim : a.limites);
  return {
    planoCodigo: codigo,
    planoNome: venceu ? (a.nome_fim as string) : a.nome,
    prazo,
    status: a.status,
    limites: limitesEfetivos(limitesDoPlano, lerLimites(a.limites_extra)),
    funcionalidades: lerFuncionalidades(venceu ? a.funcionalidades_fim : a.funcionalidades),
  };
}

/** Diferença em meses entre dois `AAAA-MM-DD` (só ano e mês contam). */
function mesesEntre(de: string, ate: string): number {
  const [ad, am] = de.split('-').map(Number) as [number, number];
  const [bd, bm] = ate.split('-').map(Number) as [number, number];
  return (bd - ad) * 12 + (bm - am);
}

/** Primeiro inteiro da chave do advisory lock por usuário (o segundo é o `usuario_id`). */
const TRAVA_DE_COTA = 7_219_002;

const SEM_ESCRITA: readonly StatusAssinatura[] = ['SOMENTE_LEITURA', 'CANCELADA'];

export class GuardaDeCotaPostgres implements GuardaDeCota<Conexao> {
  constructor(private readonly relogio: Relogio) {}

  async garantir(
    cx: Conexao,
    usuarioId: number,
    recurso: RecursoLimitado,
    quantidade: number,
  ): Promise<Result<void>> {
    if (recurso === 'mesesDeHistorico') return ok(undefined);
    const { limites } = await lerSituacaoDeCota(cx, usuarioId, this.relogio.agora());
    const limite = limites[recurso];
    if (limite === undefined) return ok(undefined);
    // Serializa as criações do mesmo usuário até o fim da transação: contar e gravar não se atravessam.
    await cx.query('SELECT pg_advisory_xact_lock($1, $2)', [TRAVA_DE_COTA, usuarioId]);
    const uso = await contarUso(cx, usuarioId, recurso);
    if (uso + quantidade > limite) return falha(cotaExcedida(recurso, limite, uso));
    return ok(undefined);
  }

  async garantirDepois(
    cx: Conexao,
    usuarioId: number,
    recurso: RecursoLimitado,
    criados: number,
  ): Promise<Result<void>> {
    if (recurso === 'mesesDeHistorico' || criados <= 0) return ok(undefined);
    const { limites } = await lerSituacaoDeCota(cx, usuarioId, this.relogio.agora());
    const limite = limites[recurso];
    if (limite === undefined) return ok(undefined);
    await cx.query('SELECT pg_advisory_xact_lock($1, $2)', [TRAVA_DE_COTA, usuarioId]);
    const uso = await contarUso(cx, usuarioId, recurso);
    return uso > limite ? falha(cotaExcedida(recurso, limite, uso - criados)) : ok(undefined);
  }

  async garantirHistorico(cx: Conexao, usuarioId: number, competencia: string): Promise<Result<void>> {
    const { limites } = await lerSituacaoDeCota(cx, usuarioId, this.relogio.agora());
    const limite = limites.mesesDeHistorico;
    if (limite === undefined) return ok(undefined);
    const atras = mesesEntre(competencia.slice(0, 10), this.relogio.hoje());
    if (atras > limite) return falha(cotaExcedida('mesesDeHistorico', limite, atras));
    return ok(undefined);
  }

  async garantirEscrita(cx: Conexao, usuarioId: number): Promise<Result<void>> {
    const { status } = await lerSituacaoDeCota(cx, usuarioId, this.relogio.agora());
    return SEM_ESCRITA.includes(status) ? falha(contaSomenteLeitura()) : ok(undefined);
  }

  async garantirFuncionalidade(
    cx: Conexao,
    usuarioId: number,
    funcionalidade: Funcionalidade,
  ): Promise<Result<void>> {
    const { funcionalidades } = await lerSituacaoDeCota(cx, usuarioId, this.relogio.agora());
    // Ausente = liberada: plano antigo e plano novo sem a chave não tiram nada de ninguém.
    return funcionalidades[funcionalidade] === false
      ? falha(funcionalidadeNaoIncluida(funcionalidade))
      : ok(undefined);
  }
}
