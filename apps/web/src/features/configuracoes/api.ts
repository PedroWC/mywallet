import type { PreferenciasDto } from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';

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
    mutationFn: (corpo: PreferenciasDto) =>
      api.requisitar<PreferenciasDto>('/preferencias', { metodo: 'PUT', corpo }),
    onSuccess: (salvas) => qc.setQueryData(CHAVE_PREFERENCIAS, salvas),
  });
}
