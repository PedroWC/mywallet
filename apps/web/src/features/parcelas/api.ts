import type {
  ListaDto,
  ParcelamentoDetalheDto,
  ParcelamentoDto,
  ParcelamentoForm,
  ParcelasAVencerDto,
  PreviaParcelamentoDto,
  ProjecaoDto,
} from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidarFinanceiro } from '../../lib/invalidacao';
import { useApi } from '../auth/ProvedorSessao';

export const CHAVE_PARCELAMENTOS = ['parcelamentos'] as const;

export interface CorpoAtualizacaoParcelamento {
  valorParcela: number;
  responsavelId: number;
  categoriaId: number | null;
}

/** Toda mutação muda parcelamentos e os lançamentos gerados (e tudo o que deriva deles). */
function useMutacao<V, R>(fn: (v: V) => Promise<R>, invalidar = true) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: invalidar ? () => invalidarFinanceiro(qc) : undefined,
  });
}

/** Prévia não grava nada: não invalida. */
export function usePreviaParcelamento() {
  const api = useApi();
  return useMutacao(
    (corpo: ParcelamentoForm) =>
      api.requisitar<PreviaParcelamentoDto>('/parcelamentos/previa', { metodo: 'POST', corpo }),
    false,
  );
}

export function useCriarParcelamento() {
  const api = useApi();
  // RNF-21: a chave evita um segundo parcelamento quando a resposta se perde e o envio é repetido.
  return useMutacao((v: { corpo: ParcelamentoForm; chave: string }) =>
    api.requisitar<ParcelamentoDetalheDto>('/parcelamentos', {
      metodo: 'POST',
      corpo: v.corpo,
      cabecalhos: { 'Idempotency-Key': v.chave },
    }),
  );
}

export function useParcelamentos() {
  const api = useApi();
  return useQuery({
    queryKey: CHAVE_PARCELAMENTOS,
    queryFn: () => api.requisitar<ListaDto<ParcelamentoDto>>('/parcelamentos'),
  });
}

/** #2: chave sob `parcelamentos`, para as mutações de fixos e parcelas a invalidarem. */
export function useProjecao(meses = 6) {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVE_PARCELAMENTOS, 'projecao', meses],
    queryFn: () => api.requisitar<ProjecaoDto>(`/projecao?meses=${meses}`),
  });
}

export function useParcelasAVencer() {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVE_PARCELAMENTOS, 'a-vencer'],
    queryFn: () => api.requisitar<ParcelasAVencerDto>('/parcelamentos/a-vencer'),
  });
}

export function useParcelamento(id: number | null) {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVE_PARCELAMENTOS, 'item', id],
    queryFn: () => api.requisitar<ParcelamentoDetalheDto>(`/parcelamentos/${id}`),
    enabled: id !== null,
  });
}

export function useAtualizarParcelamento() {
  const api = useApi();
  return useMutacao((v: { id: number; corpo: CorpoAtualizacaoParcelamento }) =>
    api.requisitar<ParcelamentoDetalheDto>(`/parcelamentos/${v.id}`, { metodo: 'PUT', corpo: v.corpo }),
  );
}

export function useCancelarParcelamento() {
  const api = useApi();
  return useMutacao((id: number) =>
    api.requisitar<ParcelamentoDetalheDto>(`/parcelamentos/${id}/cancelar`, { metodo: 'POST' }),
  );
}
