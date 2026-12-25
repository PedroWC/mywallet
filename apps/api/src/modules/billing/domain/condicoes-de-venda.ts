import type { PlanoDoCatalogo } from '../../../application/catalogo-de-planos';

/** O que a D-13 exige para vender. */
export type CondicaoDeVenda = 'GATEWAY' | 'SMTP' | 'TERMOS' | 'FORNECEDOR' | 'PLANO_PADRAO' | 'PRECO';

/** Quem vende, mostrado em `/planos` (Decreto 7.962/2013). */
export type Fornecedor = { nome: string; documento: string; endereco: string; contato: string };

export type SituacaoParaVenda = {
  gateway: boolean;
  smtp: boolean;
  termos: boolean;
  fornecedor: boolean;
  planos: readonly PlanoDoCatalogo[];
};

export const temLimites = (p: Pick<PlanoDoCatalogo, 'limites'>): boolean => Object.keys(p.limites).length > 0;

export const planosAVenda = (planos: readonly PlanoDoCatalogo[]): PlanoDoCatalogo[] =>
  planos.filter((p) => p.ativo && !p.padrao && p.precoMensal !== null);

/** Com o padrão sem limites, vencer o prazo daria uso ilimitado: nada pago nem em teste é aceito (RN-COB-03). */
export const padraoTemLimites = (planos: readonly PlanoDoCatalogo[]): boolean =>
  planos.some((p) => p.padrao && temLimites(p));

/** RN-COB-01: conferida ao ligar a venda e de novo a cada contratação. */
export function faltasParaVender(s: SituacaoParaVenda): CondicaoDeVenda[] {
  const faltas: CondicaoDeVenda[] = [];
  if (!s.gateway) faltas.push('GATEWAY');
  if (!s.smtp) faltas.push('SMTP');
  if (!s.termos) faltas.push('TERMOS');
  if (!s.fornecedor) faltas.push('FORNECEDOR');
  if (!padraoTemLimites(s.planos)) faltas.push('PLANO_PADRAO');
  if (planosAVenda(s.planos).length === 0) faltas.push('PRECO');
  return faltas;
}

const EXIGIDAS_NA_RENOVACAO: readonly CondicaoDeVenda[] = ['GATEWAY', 'PLANO_PADRAO'];

/** RN-COB-01: a quem já paga só falta o que impede cobrar, ou o que daria uso ilimitado ao vencer (RN-COB-03). */
export const faltasParaRenovar = (faltas: readonly CondicaoDeVenda[]): CondicaoDeVenda[] =>
  faltas.filter((f) => EXIGIDAS_NA_RENOVACAO.includes(f));
