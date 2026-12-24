import { ErroDeNegocio } from './erros';

/** Chaves estáveis dos limites de um plano (ADR-18). Chave ausente em `limites` = sem limite. */
export const RECURSOS_LIMITADOS = [
  'lancamentosPorMes',
  'faturasPorMes',
  'mesesDeHistorico',
  'meiosPagamento',
  'responsaveis',
  'veiculos',
  'recorrencias',
  'etiquetas',
  'tokensApi',
] as const;

export type RecursoLimitado = (typeof RECURSOS_LIMITADOS)[number];
export type Limites = Partial<Record<RecursoLimitado, number>>;

export const STATUS_ASSINATURA = ['TESTE', 'ATIVA', 'SOMENTE_LEITURA', 'CANCELADA'] as const;
export type StatusAssinatura = (typeof STATUS_ASSINATURA)[number];

/** O que um plano pode deixar de fora (B3, RN-FUN-01). Chave ausente = liberada; só `false` bloqueia. */
export const FUNCIONALIDADES = ['importacaoPdf', 'relatorioAnual', 'tokenApi', 'modo503020'] as const;
export type Funcionalidade = (typeof FUNCIONALIDADES)[number];
export type Funcionalidades = Partial<Record<Funcionalidade, boolean>>;

/** De onde vem o prazo do plano (T2-O7). `PADRAO` = sem prazo. */
export const ORIGENS_DA_ASSINATURA = ['PADRAO', 'CORTESIA', 'TESTE', 'PAGA'] as const;
export type OrigemDaAssinatura = (typeof ORIGENS_DA_ASSINATURA)[number];

/** O que `assinatura` guarda sobre prazo; `temVolta` = há plano para depois do fim. */
export type PrazoGravado = {
  origem: OrigemDaAssinatura;
  fimEm: Date | null;
  pagoAte: Date | null;
  renovacaoCanceladaEm: Date | null;
  temVolta: boolean;
};

export type PrazoEfetivo = {
  venceu: boolean;
  origem: OrigemDaAssinatura;
  cortesiaAte: Date | null;
  testeAte: Date | null;
  pagoAte: Date | null;
  emCarencia: boolean;
  renovacaoCancelada: boolean;
};

/**
 * RN-PLA-06, RN-COB-03: o prazo é resolvido na leitura, sem rotina que derrube contas. Vencido, vale o plano de
 * volta. `PADRAO` com fim é a cortesia gravada pela versão anterior da API.
 */
export function prazoEfetivo(p: PrazoGravado, agora: Date): PrazoEfetivo {
  const venceu = p.fimEm !== null && p.temVolta && p.fimEm.getTime() <= agora.getTime();
  const semPrazo = venceu || p.fimEm === null;
  const origem = semPrazo ? 'PADRAO' : p.origem === 'PADRAO' ? 'CORTESIA' : p.origem;
  const paga = origem === 'PAGA';
  return {
    venceu,
    origem,
    cortesiaAte: origem === 'CORTESIA' ? p.fimEm : null,
    testeAte: origem === 'TESTE' ? p.fimEm : null,
    pagoAte: paga ? p.pagoAte : null,
    emCarencia: paga && p.pagoAte !== null && p.pagoAte.getTime() <= agora.getTime(),
    renovacaoCancelada: paga && p.renovacaoCanceladaEm !== null,
  };
}

/** O que a assinatura de um usuário permite agora: plano efetivo, status e limites já somados. */
export type SituacaoDeCota = {
  planoCodigo: string;
  planoNome: string;
  prazo: PrazoEfetivo;
  status: StatusAssinatura;
  limites: Limites;
  funcionalidades: Funcionalidades;
};

/** Limite extra (cota extra do admin) vale sobre o do plano, recurso a recurso. */
/** O driver entrega `jsonb` como texto (infra/postgres/tipos.ts): converte para `Limites`. */
export function lerLimites(valor: string | Limites | null | undefined): Limites {
  return lerJson(valor);
}

export function lerFuncionalidades(valor: string | Funcionalidades | null | undefined): Funcionalidades {
  return lerJson(valor);
}

function lerJson<T extends object>(valor: string | T | null | undefined): T | Record<string, never> {
  if (valor === null || valor === undefined) return {};
  return typeof valor === 'string' ? (JSON.parse(valor) as T) : valor;
}

export function limitesEfetivos(plano: Limites, extra: Limites): Limites {
  return { ...plano, ...extra };
}

/** RN-PLA-03. */
export const cotaExcedida = (recurso: RecursoLimitado, limite: number, uso: number): ErroDeNegocio =>
  new ErroDeNegocio('REGRA', 'COTA_EXCEDIDA', 'Você atingiu o limite do seu plano para este recurso.', {
    recurso,
    limite,
    uso,
  });

/** RN-FUN-01: o recurso existe, mas o plano da pessoa não o inclui. */
export const funcionalidadeNaoIncluida = (funcionalidade: Funcionalidade): ErroDeNegocio =>
  new ErroDeNegocio('REGRA', 'FUNCIONALIDADE_NAO_INCLUIDA', 'Seu plano não inclui este recurso.', {
    funcionalidade,
  });

/** RN-PLA-04. */
export const contaSomenteLeitura = (): ErroDeNegocio =>
  new ErroDeNegocio(
    'REGRA',
    'CONTA_SOMENTE_LEITURA',
    'Sua conta está em modo somente leitura: você pode consultar e exportar, mas não alterar.',
  );
