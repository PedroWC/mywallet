import {
  type Centavos,
  ErroDeNegocio,
  type Funcionalidades,
  type Limites,
  type OrigemDaAssinatura,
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
  readonly funcionalidades: Funcionalidades;
  /** `null` = não é vendido (T2-O7). */
  readonly precoMensal: Centavos | null;
  readonly atualizadoEm: Date;
}

/** O que o admin edita num plano. */
export type DadosDoPlano = Pick<
  Plano,
  'nome' | 'ativo' | 'padrao' | 'limites' | 'funcionalidades' | 'precoMensal'
>;

export interface Assinatura {
  readonly usuarioId: number;
  readonly planoId: number;
  readonly status: StatusAssinatura;
  readonly limitesExtra: Limites;
  readonly fimEm: Date | null;
  readonly planoAposFimId: number | null;
  readonly origem: OrigemDaAssinatura;
  readonly gratisAte: Date | null;
  readonly pagoAte: Date | null;
  readonly renovacaoCanceladaEm: Date | null;
  readonly motivo: string | null;
}

/** Assinatura com o plano já resolvido, para a listagem do admin (sem dado financeiro, D-11). */
export interface AssinaturaComPlano extends Assinatura {
  readonly planoCodigo: string;
  readonly planoNome: string;
  /** Plano para o qual a conta volta no fim do prazo. */
  readonly planoAposFim: { id: number; codigo: string; nome: string } | null;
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

/** RN-PLA-06: plano e cortesia de quem está pagando só mudam pela própria cobrança. */
export const assinaturaComCobranca = () =>
  new ErroDeNegocio(
    'REGRA',
    'ASSINATURA_COM_COBRANCA',
    'Esta conta tem um plano pago em vigor. Você pode mudar a situação e a cota extra, mas não o plano nem a cortesia.',
  );

export const planoPadraoInvalido = () =>
  new ErroDeNegocio('REGRA', 'PLANO_PADRAO_INVALIDO', 'O plano padrão precisa estar ativo.');

/** RN-PLA-05: todo ajuste do admin leva motivo. */
export function motivoValido(motivo: string): string | null {
  const m = motivo.trim();
  return m === '' ? null : m;
}
