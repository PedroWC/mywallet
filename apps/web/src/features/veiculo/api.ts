import type { EstatisticasVeiculoDto } from '@extrato/shared';
import { useQuery } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';

export const CHAVE_ESTATISTICAS_VEICULO = ['estatisticas-veiculo'] as const;

/** RN-VEI-05..07: estatísticas mensais do veículo no período (datas de negócio AAAA-MM-DD). */
export const useEstatisticasVeiculo = (veiculoId: number | undefined, de: string, ate: string) => {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVE_ESTATISTICAS_VEICULO, veiculoId, de, ate],
    queryFn: () =>
      api.requisitar<EstatisticasVeiculoDto>(
        `/veiculos/${veiculoId}/estatisticas?de=${de}&ate=${ate}&agrupar=mes`,
      ),
    enabled: veiculoId !== undefined,
  });
};
