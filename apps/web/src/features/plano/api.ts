import type { MeuPlanoDto, RecursoLimitadoDto } from '@extrato/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';

export const CHAVE_MEU_PLANO = ['eu', 'plano'] as const;

/** ADR-18: o plano do próprio usuário, os limites que valem e o uso. */
export function useMeuPlano() {
  const api = useApi();
  return useQuery({
    queryKey: CHAVE_MEU_PLANO,
    queryFn: () => api.requisitar<MeuPlanoDto>('/eu/plano'),
  });
}

/** B4: pede ao admin mais cota; só registra o pedido (sem cobrança até a T2-O7). */
export function usePedirAmpliacao() {
  const api = useApi();
  return useMutation({
    mutationFn: (v: { recurso?: RecursoLimitadoDto }) =>
      api.requisitar<void>('/eu/plano/ampliacao', { metodo: 'POST', corpo: v }),
  });
}
