import type { MeuPlanoDto } from '@extrato/shared';
import { useQuery } from '@tanstack/react-query';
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
