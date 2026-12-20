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

/** O que a assinatura de um usuário permite agora: plano efetivo, status e limites já somados. */
export type SituacaoDeCota = {
  planoCodigo: string;
  planoNome: string;
  /** Cortesia ainda em vigor: quando a conta volta ao plano de antes. */
  cortesiaAte: Date | null;
  status: StatusAssinatura;
  limites: Limites;
};

/** Limite extra (cota extra do admin) vale sobre o do plano, recurso a recurso. */
/** O driver entrega `jsonb` como texto (infra/postgres/tipos.ts): converte para `Limites`. */
export function lerLimites(valor: string | Limites | null | undefined): Limites {
  if (valor === null || valor === undefined) return {};
  return typeof valor === 'string' ? (JSON.parse(valor) as Limites) : valor;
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

/** RN-PLA-04. */
export const contaSomenteLeitura = (): ErroDeNegocio =>
  new ErroDeNegocio(
    'REGRA',
    'CONTA_SOMENTE_LEITURA',
    'Sua conta está em modo somente leitura: você pode consultar e exportar, mas não alterar.',
  );
