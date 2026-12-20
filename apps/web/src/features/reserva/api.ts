import type { MetaReservaDto, MetaReservaEntrada, ReservaDto } from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';
import { CHAVE_RESUMO_MES } from '../mes/api';

export const CHAVE_RESERVA = ['reserva'] as const;

export const useReserva = (opcoes: { habilitada?: boolean } = {}) => {
  const api = useApi();
  return useQuery({
    queryKey: CHAVE_RESERVA,
    enabled: opcoes.habilitada ?? true,
    queryFn: () => api.requisitar<ReservaDto>('/reserva'),
  });
};

/** HU-24 #3: a meta nova vale desde o mês atual; invalida a reserva, o resumo do mês e o relatório anual. */
export function useDefinirMeta() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (corpo: MetaReservaEntrada) =>
      api.requisitar<MetaReservaDto | null>('/reserva/meta', { metodo: 'PUT', corpo }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: CHAVE_RESERVA }),
        qc.invalidateQueries({ queryKey: CHAVE_RESUMO_MES }),
        qc.invalidateQueries({ queryKey: ['relatorio-anual'] }),
      ]),
  });
}
