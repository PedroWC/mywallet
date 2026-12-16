// O anel de foco vem da regra global em styles.css (cor por tema).
const BASE_BOTAO =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-base font-medium transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100';

export const BOTAO_PRIMARIO = `${BASE_BOTAO} bg-marca-700 text-white shadow-sm hover:bg-marca-800 active:bg-marca-900 dark:bg-marca-400 dark:text-slate-950 dark:hover:bg-marca-300 dark:active:bg-marca-200`;
export const BOTAO_SECUNDARIO = `${BASE_BOTAO} border border-slate-500 bg-white text-slate-900 hover:bg-slate-100 active:bg-slate-200 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 dark:active:bg-slate-700`;
export const BOTAO_FANTASMA = `${BASE_BOTAO} text-marca-800 hover:bg-marca-50 active:bg-marca-100 dark:text-marca-300 dark:hover:bg-slate-800 dark:active:bg-slate-700`;
export const BOTAO_PERIGO = `${BASE_BOTAO} bg-red-700 text-white shadow-sm hover:bg-red-800 active:bg-red-900 dark:bg-red-500 dark:text-slate-950 dark:hover:bg-red-400`;
export const LINK =
  'inline-flex min-h-11 items-center text-marca-800 underline underline-offset-2 hover:text-marca-900 dark:text-marca-300 dark:hover:text-marca-200';
export const CLASSE_SELECT =
  'min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-base text-slate-900 dark:border-slate-400 dark:bg-slate-900 dark:text-slate-100';
/** Superfície padrão de cartão. */
export const CARTAO =
  'rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800';
