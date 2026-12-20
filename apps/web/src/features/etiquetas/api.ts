import type { EtiquetaResumoDto } from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidarFinanceiro } from '../../lib/invalidacao';
import { useApi } from '../auth/ProvedorSessao';

export const CHAVE_ETIQUETAS = ['etiquetas'] as const;

/** #8: etiquetas do usuário com quantidade e total do evento. Só online (como o resto fora da fila). */
export function useEtiquetas(habilitada = true) {
  const api = useApi();
  return useQuery({
    queryKey: CHAVE_ETIQUETAS,
    queryFn: () => api.requisitar<{ itens: EtiquetaResumoDto[] }>('/etiquetas'),
    enabled: habilitada,
  });
}

/** Etiqueta mexe nos totais por etiqueta e nas listas de lançamentos (nome e vínculo). */
function useMutacaoDeEtiqueta<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([qc.invalidateQueries({ queryKey: CHAVE_ETIQUETAS }), invalidarFinanceiro(qc)]),
  });
}

export function useCriarEtiqueta() {
  const api = useApi();
  return useMutacaoDeEtiqueta((v: { nome: string }) =>
    api.requisitar<EtiquetaResumoDto>('/etiquetas', { metodo: 'POST', corpo: v }),
  );
}

export function useRenomearEtiqueta() {
  const api = useApi();
  return useMutacaoDeEtiqueta((v: { id: number; nome: string }) =>
    api.requisitar<{ id: number; nome: string }>(`/etiquetas/${v.id}`, {
      metodo: 'PATCH',
      corpo: { nome: v.nome },
    }),
  );
}

export function useExcluirEtiqueta() {
  const api = useApi();
  return useMutacaoDeEtiqueta((v: { id: number }) =>
    api.requisitar<void>(`/etiquetas/${v.id}`, { metodo: 'DELETE' }),
  );
}
