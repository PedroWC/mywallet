import type { Limites } from '../../../shared-kernel';

/** A2 (ADR-19): modo do cadastro público. O padrão é FECHADO. */
export type ModoCadastro = 'FECHADO' | 'LISTA_DE_ESPERA' | 'ABERTO';

/** O que falta para abrir (D-12, RN-CAD-06). */
export type PreCondicaoDeAbertura = 'HCAPTCHA' | 'TERMOS' | 'SMTP' | 'PLANO_PADRAO';

export interface ConfiguracaoCadastro {
  readonly modo: ModoCadastro;
  readonly limiteUsuarios: number | null;
  readonly atualizadoEm: Date;
}

export interface CondicoesDeAbertura {
  captcha: boolean;
  termos: boolean;
  smtp: boolean;
  /** Limites do plano que a conta nova recebe; sem nenhum, o cadastro público daria uso ilimitado (CA-U05). */
  limitesDoPlanoPadrao: Limites;
}

/** RN-CAD-06: a lista de espera grava um aceite e recebe pedido anônimo; abrir ainda envia e-mail e cria conta. */
export function faltasPara(modo: ModoCadastro, c: CondicoesDeAbertura): PreCondicaoDeAbertura[] {
  if (modo === 'FECHADO') return [];
  const faltas: PreCondicaoDeAbertura[] = [];
  if (!c.captcha) faltas.push('HCAPTCHA');
  if (!c.termos) faltas.push('TERMOS');
  if (modo === 'LISTA_DE_ESPERA') return faltas;
  if (!c.smtp) faltas.push('SMTP');
  if (Object.keys(c.limitesDoPlanoPadrao).length === 0) faltas.push('PLANO_PADRAO');
  return faltas;
}

/**
 * RN-CAD-05: o modo que vale agora. As pré-condições são conferidas de novo aqui, porque uma chave pode sair do
 * ambiente e o plano padrão pode mudar depois de aberto. Teto atingido ou condição perdida viram lista de espera.
 */
export function modoEfetivo(
  config: Pick<ConfiguracaoCadastro, 'modo' | 'limiteUsuarios'>,
  contas: number,
  c: CondicoesDeAbertura,
): ModoCadastro {
  if (config.modo === 'FECHADO' || faltasPara('LISTA_DE_ESPERA', c).length > 0) return 'FECHADO';
  if (config.modo === 'LISTA_DE_ESPERA' || faltasPara('ABERTO', c).length > 0) return 'LISTA_DE_ESPERA';
  return config.limiteUsuarios !== null && contas >= config.limiteUsuarios ? 'LISTA_DE_ESPERA' : 'ABERTO';
}

export interface EntradaNaLista {
  readonly id: number;
  readonly email: string;
  readonly criadoEm: Date;
  readonly liberadoEm: Date | null;
}

export type TipoDeTermo = 'TERMOS' | 'PRIVACIDADE';

export interface AceiteDeTermo {
  readonly tipo: TipoDeTermo;
  readonly versao: string;
  readonly aceitoEm: Date;
}

export interface TextoLegal {
  readonly versao: string;
  readonly texto: string;
}

/** Pedido de cadastro à espera da confirmação do e-mail (RN-CAD-03). */
export interface CadastroPendente {
  readonly id: number;
  readonly email: string;
  readonly versoes: Readonly<Record<TipoDeTermo, string>>;
  readonly criadoEm: Date;
  readonly expiraEm: Date;
  readonly usadoEm: Date | null;
}

/** Textos vigentes; `null` enquanto o controlador não estiver identificado no ambiente (sem termo não se abre). */
export type TextosLegais = Readonly<Record<TipoDeTermo, TextoLegal>> | null;
