import {
  ErroDeNegocio,
  type Limites,
  type RecursoLimitado,
  type StatusAssinatura,
} from '../../../shared-kernel';

/** Recursos com contagem de uso; `mesesDeHistorico` só limita a data e não tem uso. */
export type RecursoContado = Exclude<RecursoLimitado, 'mesesDeHistorico'>;
export type UsoDeCota = Record<RecursoContado, number>;

export interface Plano {
  readonly id: number;
  readonly codigo: string;
  readonly nome: string;
  readonly ativo: boolean;
  readonly padrao: boolean;
  readonly limites: Limites;
  readonly atualizadoEm: Date;
}

export interface Assinatura {
  readonly usuarioId: number;
  readonly planoId: number;
  readonly status: StatusAssinatura;
  readonly limitesExtra: Limites;
  readonly fimEm: Date | null;
  readonly planoAposFimId: number | null;
  readonly motivo: string | null;
}

/** Assinatura com o plano já resolvido, para a listagem do admin (sem dado financeiro, D-11). */
export interface AssinaturaComPlano extends Assinatura {
  readonly planoCodigo: string;
  readonly planoNome: string;
}

export const planoInexistente = () =>
  new ErroDeNegocio('NAO_ENCONTRADO', 'PLANO_INEXISTENTE', 'Plano não encontrado.');

export const motivoObrigatorio = () =>
  new ErroDeNegocio('REGRA', 'MOTIVO_OBRIGATORIO', 'Informe o motivo da alteração.', {
    erros: [{ campo: 'motivo', mensagem: 'Informe o motivo da alteração.' }],
  });

export const cortesiaSemFim = () =>
  new ErroDeNegocio(
    'REGRA',
    'CORTESIA_SEM_FIM',
    'A cortesia precisa de uma data de fim futura, de até 1 ano.',
    {
      erros: [{ campo: 'cortesia', mensagem: 'Informe até quando vale a cortesia.' }],
    },
  );

/** Cortesia sem prazo vira plano permanente sem rastro: no máximo 1 ano. */
export const CORTESIA_MAXIMA_MS = 366 * 86_400_000;

export const rebaixamentoProprio = () =>
  new ErroDeNegocio(
    'REGRA',
    'ASSINATURA_PROPRIA_BLOQUEADA',
    'Você não pode colocar a própria conta em somente leitura ou cancelada.',
  );

export const planoPadraoInvalido = () =>
  new ErroDeNegocio('REGRA', 'PLANO_PADRAO_INVALIDO', 'O plano padrão precisa estar ativo.');

/** RN-PLA-05: todo ajuste do admin leva motivo. */
export function motivoValido(motivo: string): string | null {
  const m = motivo.trim();
  return m === '' ? null : m;
}
