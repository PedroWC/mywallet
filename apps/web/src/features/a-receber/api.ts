import type { AcertoDto, AReceberDto, ExtratoResponsavelDto } from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';

export const useAReceber = () => {
  const api = useApi();
  return useQuery({
    queryKey: ['a-receber'],
    queryFn: () => api.requisitar<AReceberDto>('/a-receber'),
  });
};

export const useExtratoResponsavel = (id: number) => {
  const api = useApi();
  return useQuery({
    enabled: Number.isInteger(id) && id > 0,
    queryKey: ['a-receber', id],
    queryFn: () => api.requisitar<ExtratoResponsavelDto>(`/a-receber/${id}`),
  });
};

function useInvalidar() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['a-receber'] }),
      qc.invalidateQueries({ queryKey: ['resumo-mes'] }),
    ]);
}

export interface CorpoAcerto {
  valor: number;
  data: string;
  sentido: 'RECEBIDO' | 'PAGO';
  observacao: string | null;
}

/** HU-23 #3, RNF-21: o acerto leva `Idempotency-Key`. */
export function useRegistrarAcerto(responsavelId: number) {
  const api = useApi();
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (v: { corpo: CorpoAcerto; chave: string }) =>
      api.requisitar<AcertoDto>(`/a-receber/${responsavelId}/acertos`, {
        metodo: 'POST',
        corpo: v.corpo,
        cabecalhos: { 'Idempotency-Key': v.chave },
      }),
    onSuccess: invalidar,
  });
}

export function useExcluirAcerto() {
  const api = useApi();
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (id: number) => api.requisitar<void>(`/a-receber/acertos/${id}`, { metodo: 'DELETE' }),
    onSuccess: invalidar,
  });
}
