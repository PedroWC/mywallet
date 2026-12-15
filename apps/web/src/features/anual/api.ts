import type { RelatorioAnualDto } from '@extrato/shared';
import { useQuery } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';

export const useRelatorioAnual = (ano: number | undefined) => {
  const api = useApi();
  return useQuery({
    queryKey: ['relatorio-anual', ano],
    queryFn: () => api.requisitar<RelatorioAnualDto>(`/relatorios/anual?ano=${ano}`),
    enabled: ano !== undefined,
  });
};
