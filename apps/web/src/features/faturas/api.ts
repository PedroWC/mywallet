import type {
  CandidatoItemDto,
  ConferenciaDto,
  LancamentoDto,
  ListaDto,
  ListaFaturasDto,
} from '@extrato/shared';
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
    enabled: Number.isInteger(id) && id > 0,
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

const useInvalidarDerivados = () => {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['faturas'] }),
      qc.invalidateQueries({ queryKey: ['lancamentos'] }),
      qc.invalidateQueries({ queryKey: ['resumo-mes'] }),
    ]);
};

/** HU-20: cada ação devolve a conferência inteira; o cache é substituído sem novo GET. */
export function useResolverItem(faturaId: number) {
  const api = useApi();
  const qc = useQueryClient();
  const invalidar = useInvalidarDerivados();
  return useMutation({
    mutationFn: (v: { itemId: number; corpo: Record<string, unknown> }) =>
      api.requisitar<ConferenciaDto>(`/faturas/${faturaId}/itens/${v.itemId}`, {
        metodo: 'PATCH',
        corpo: v.corpo,
      }),
    onSuccess: (conferencia) => {
      qc.setQueryData(['fatura', faturaId], conferencia);
      return Promise.all([
        qc.invalidateQueries({ queryKey: ['fatura', faturaId, 'candidatos'] }),
        invalidar(),
      ]);
    },
  });
}

export function useCandidatos(faturaId: number, itemId: number, habilitado: boolean) {
  const api = useApi();
  return useQuery({
    enabled: habilitado,
    queryKey: ['fatura', faturaId, 'candidatos', itemId],
    queryFn: () =>
      api.requisitar<ListaDto<CandidatoItemDto>>(`/faturas/${faturaId}/itens/${itemId}/candidatos`),
  });
}

export function useReprocessar(faturaId: number) {
  const api = useApi();
  const qc = useQueryClient();
  const invalidar = useInvalidarDerivados();
  return useMutation({
    mutationFn: () => api.requisitar<ConferenciaDto>(`/faturas/${faturaId}/reprocessar`, { metodo: 'POST' }),
    onSuccess: (conferencia) => {
      qc.setQueryData(['fatura', faturaId], conferencia);
      return invalidar();
    },
  });
}

/** HU-21 #2: "Mover para a próxima fatura". */
export function useMoverCompetencia() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { lancamentoId: number; competencia: string; confirmarConferido?: boolean }) =>
      api.requisitar<LancamentoDto>(`/lancamentos/${v.lancamentoId}/competencia`, {
        metodo: 'PUT',
        corpo: v.confirmarConferido
          ? { competencia: v.competencia, confirmarConferido: true }
          : { competencia: v.competencia },
      }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['fatura'] }),
        qc.invalidateQueries({ queryKey: ['faturas'] }),
        qc.invalidateQueries({ queryKey: ['lancamentos'] }),
        qc.invalidateQueries({ queryKey: ['resumo-mes'] }),
      ]),
  });
}

function useMutacaoDeFechamento(faturaId: number, acao: 'fechar' | 'reabrir') {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (corpo?: { nota: string | null }) =>
      api.requisitar<ConferenciaDto>(`/faturas/${faturaId}/${acao}`, {
        metodo: 'POST',
        ...(corpo ? { corpo } : {}),
      }),
    onSuccess: (conferencia) => {
      qc.setQueryData(['fatura', faturaId], conferencia);
      return Promise.all([
        qc.invalidateQueries({ queryKey: ['faturas'] }),
        qc.invalidateQueries({ queryKey: ['lancamentos'] }),
        qc.invalidateQueries({ queryKey: ['resumo-mes'] }),
      ]);
    },
  });
}

/** HU-22: fechar a fatura (nota obrigatória quando a diferença ≠ 0). */
export const useFecharFatura = (id: number) => useMutacaoDeFechamento(id, 'fechar');

/** HU-22 #4: reabrir a fatura fechada. */
export const useReabrirFatura = (id: number) => useMutacaoDeFechamento(id, 'reabrir');

/** Fatura importada no cartão ou mês errado: apaga a fatura EM_CONFERENCIA (os lançamentos ficam). */
export function useExcluirFatura(faturaId: number) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.requisitar<void>(`/faturas/${faturaId}`, { metodo: 'DELETE' }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: ['fatura', faturaId] });
      return Promise.all([
        qc.invalidateQueries({ queryKey: ['faturas'] }),
        qc.invalidateQueries({ queryKey: ['lancamentos'] }),
        qc.invalidateQueries({ queryKey: ['resumo-mes'] }),
      ]);
    },
  });
}
