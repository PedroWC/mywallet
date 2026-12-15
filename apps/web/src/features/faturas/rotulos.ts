import type { StatusFatura, StatusItemFatura } from '@extrato/shared';

export const ROTULO_STATUS_ITEM: Record<StatusItemFatura, string> = {
  PENDENTE: 'Pendente',
  CONFERIDO: 'Conferido',
  PROVAVEL: 'Provável',
  DIVERGENTE: 'Divergente',
  SO_NA_FATURA: 'Só na fatura',
  DUPLICADO: 'Duplicado',
  IGNORADO: 'Ignorado',
};

export const ROTULO_STATUS_FATURA: Record<StatusFatura, string> = {
  EM_CONFERENCIA: 'Em conferência',
  FECHADA: 'Fechada',
};

/** Ícone decorativo (aria-hidden): o status sempre aparece também em texto. */
export const ICONE_STATUS_ITEM: Record<StatusItemFatura, string> = {
  PENDENTE: '…',
  CONFERIDO: '✓',
  PROVAVEL: '?',
  DIVERGENTE: '⚠',
  SO_NA_FATURA: '●',
  DUPLICADO: '⧉',
  IGNORADO: '–',
};

/** Ordem dos chips de status na conferência. */
export const ORDEM_STATUS_ITEM: readonly StatusItemFatura[] = [
  'PENDENTE',
  'PROVAVEL',
  'DIVERGENTE',
  'SO_NA_FATURA',
  'DUPLICADO',
  'CONFERIDO',
  'IGNORADO',
];

export type AcaoDoItem = 'CONFIRMAR' | 'AJUSTAR' | 'VINCULAR' | 'CRIAR_LANCAMENTO' | 'IGNORAR' | 'DESFAZER';

/** Mesma matriz do domínio da API (`resolucao.ts`); a API segue como autoridade. */
export function acoesValidas(
  status: StatusItemFatura,
  temLancamento: boolean,
  decisaoUsuario: boolean,
): AcaoDoItem[] {
  switch (status) {
    case 'PROVAVEL':
      return temLancamento ? ['CONFIRMAR', 'AJUSTAR', 'VINCULAR', 'IGNORAR'] : ['VINCULAR', 'IGNORAR'];
    case 'DIVERGENTE':
      return temLancamento ? ['AJUSTAR', 'VINCULAR', 'IGNORAR'] : ['VINCULAR', 'IGNORAR'];
    case 'SO_NA_FATURA':
      return ['CRIAR_LANCAMENTO', 'VINCULAR', 'IGNORAR'];
    case 'DUPLICADO':
      return ['CRIAR_LANCAMENTO', 'VINCULAR', 'IGNORAR'];
    case 'CONFERIDO':
      return ['DESFAZER'];
    case 'IGNORADO':
      // A API recusa (409 ACAO_INVALIDA_PARA_ITEM) desfazer o ignorado automático.
      return decisaoUsuario ? ['DESFAZER'] : [];
    default:
      return [];
  }
}

/** `'2026-12-11'` → `'11/12'`. */
export const ddmm = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

/** Competência seguinte (`'2026-12'` → `'2027-01'`). */
export function competenciaSeguinte(competencia: string): string {
  const ano = Number(competencia.slice(0, 4));
  const mes = Number(competencia.slice(5, 7));
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, '0')}`;
}

/** Campos a ajustar no lançamento: só o que difere (não sobrescreve a data do usuário se só o valor difere). */
export function camposDeAjuste(item: {
  diferencaValor: number | null;
  diferencaDias: number | null;
}): ('VALOR' | 'DATA')[] {
  const campos: ('VALOR' | 'DATA')[] = [];
  if (item.diferencaValor !== null && item.diferencaValor !== 0) campos.push('VALOR');
  if (item.diferencaDias !== null && item.diferencaDias !== 0) campos.push('DATA');
  return campos.length > 0 ? campos : ['VALOR', 'DATA'];
}
