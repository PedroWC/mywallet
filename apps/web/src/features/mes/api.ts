import type { ResumoMesDto } from '@extrato/shared';
import { useQuery } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';

export const CHAVE_RESUMO_MES = ['resumo-mes'] as const;

/** RF-MES: resumo do mês (centavos). `competencia` indefinida aguarda os padrões. */
export function useResumoMes(competencia: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVE_RESUMO_MES, competencia],
    queryFn: () => api.requisitar<ResumoMesDto>(`/mes/resumo?competencia=${competencia}`),
    enabled: competencia !== undefined,
  });
}
