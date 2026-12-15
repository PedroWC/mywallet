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
