import type { CategoriasAnuaisDto, RelatorioAnualDto } from '@extrato/shared';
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

export const useCategoriasDoAno = (ano: number | undefined) => {
  const api = useApi();
  return useQuery({
    queryKey: ['relatorio-anual', 'categorias', ano],
    queryFn: () => api.requisitar<CategoriasAnuaisDto>(`/relatorios/anual/categorias?ano=${ano}`),
    enabled: ano !== undefined,
  });
};
