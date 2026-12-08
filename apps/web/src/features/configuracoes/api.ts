import type { PreferenciasDto, PreferenciasEntrada } from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
    },
  });
}
