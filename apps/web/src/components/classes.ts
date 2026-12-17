// O anel de foco vem da regra global em styles.css (var(--marca)).
const BASE_BOTAO =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-base font-semibold transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100';

export const BOTAO_PRIMARIO = `${BASE_BOTAO} bg-marca text-sobre-marca hover:opacity-90 active:opacity-80`;
export const BOTAO_SECUNDARIO = `${BASE_BOTAO} border border-campo bg-superficie text-texto hover:bg-fundo`;
export const BOTAO_FANTASMA = `${BASE_BOTAO} text-link hover:bg-superficie`;
export const BOTAO_PERIGO = `${BASE_BOTAO} bg-perigo text-sobre-perigo hover:opacity-90`;
export const LINK =
  'inline-flex min-h-11 items-center font-semibold text-link underline-offset-2 hover:underline';
export const CLASSE_CAMPO = 'min-h-11 rounded-xl border border-campo bg-superficie px-3 text-base text-texto';
export const CLASSE_SELECT = CLASSE_CAMPO;
/** Superfície padrão de grupo/cartão. */
export const SUPERFICIE = 'rounded-2xl bg-superficie';
/** Alias até a Tarefa 16, para telas ainda não migradas. */
export const CARTAO = SUPERFICIE;
