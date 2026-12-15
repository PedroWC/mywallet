import type { ConferenciaDto, ListaFaturasDto } from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';

export const useFaturas = () => {
  const api = useApi();
  return useQuery({
    queryKey: ['faturas'],
    queryFn: () => api.requisitar<ListaFaturasDto>('/faturas'),
  });
};

export const useConferencia = (id: number) => {
  const api = useApi();
  return useQuery({
    queryKey: ['fatura', id],
    queryFn: () => api.requisitar<ConferenciaDto>(`/faturas/${id}`),
  });
};

export interface VarsImportarFatura {
  arquivo: File;
  meioPagamentoId: number;
  competencia: string;
  substituir: boolean;
  senha?: string;
}

export function useImportarFatura() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    gcTime: 0, // não reter arquivo/senha no MutationCache
    mutationFn: (v: VarsImportarFatura) => {
      const form = new FormData();
      form.append('arquivo', v.arquivo);
      form.append('meioPagamentoId', String(v.meioPagamentoId));
      form.append('competencia', v.competencia);
      form.append('substituir', String(v.substituir));
      if (v.senha) form.append('senha', v.senha);
      return api.requisitar<ConferenciaDto>('/faturas/importar', { metodo: 'POST', corpo: form });
    },
    onSuccess: (conferencia) => {
      qc.setQueryData(['fatura', conferencia.fatura.id], conferencia);
      return Promise.all([
        qc.invalidateQueries({ queryKey: ['faturas'] }),
        qc.invalidateQueries({ queryKey: ['lancamentos'] }),
        qc.invalidateQueries({ queryKey: ['resumo-mes'] }),
      ]);
    },
  });
}
