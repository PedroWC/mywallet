import type { PreferenciasDto, PreferenciasEntrada, SessaoAtivaDto } from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidarCifrasDePreferencia } from '../../lib/invalidacao';
import { useApi } from '../auth/ProvedorSessao';
import { CHAVE_LANCAMENTOS } from '../lancamentos/api';

export const CHAVE_PREFERENCIAS = ['preferencias'] as const;

export function usePreferencias() {
  const api = useApi();
  return useQuery({
    queryKey: CHAVE_PREFERENCIAS,
    queryFn: () => api.requisitar<PreferenciasDto>('/preferencias'),
  });
}

export function useSalvarPreferencias() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (corpo: PreferenciasEntrada) =>
      api.requisitar<PreferenciasDto>('/preferencias', { metodo: 'PUT', corpo }),
    onSuccess: (salvas) => {
      qc.setQueryData(CHAVE_PREFERENCIAS, salvas);
      // O fuso define o "hoje" dos padrões do formulário e as datas da lista.
      void qc.invalidateQueries({ queryKey: CHAVE_LANCAMENTOS });
      // `incluirTerceirosNoSaldo` (RN-ARE-04) muda as cifras de resumo, anual, a receber e reserva.
      void invalidarCifrasDePreferencia(qc);
    },
  });
}

export const CHAVE_SESSOES = ['sessoes'] as const;

export function useSessoes() {
  const api = useApi();
  return useQuery({
    queryKey: CHAVE_SESSOES,
    queryFn: () => api.requisitar<{ itens: SessaoAtivaDto[] }>('/auth/sessoes'),
  });
}

export function useEncerrarSessao() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.requisitar<void>(`/auth/sessoes/${id}`, { metodo: 'DELETE' }),
    // Também no erro: um 404 (já encerrada em outro aparelho) tem de tirar o item da lista.
    onSettled: () => qc.invalidateQueries({ queryKey: CHAVE_SESSOES }),
  });
}

export function useEncerrarOutrasSessoes() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.requisitar<{ encerradas: number }>('/auth/sessoes/encerrar-outras', { metodo: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_SESSOES }),
  });
}
