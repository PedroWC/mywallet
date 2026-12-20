import type {
  ListaDto,
  PreviaGeracaoDto,
  RecorrenciaDto,
  ResultadoGeracaoDto,
  SugestoesDeFixoDto,
  TipoRecorrencia,
} from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidarFinanceiro } from '../../lib/invalidacao';
import { useApi } from '../auth/ProvedorSessao';

export const CHAVE_RECORRENCIAS = ['recorrencias'] as const;

export interface CorpoRecorrencia {
  descricao: string;
  estabelecimento?: string;
  tipo: TipoRecorrencia;
  valorPadrao: number;
  valorVariavel: boolean;
  diaMes: number;
  meioPagamentoId: number | null;
  responsavelId: number;
  categoriaId: number | null;
  inicioCompetencia: string;
}

export function useRecorrencias() {
  const api = useApi();
  return useQuery({
    queryKey: CHAVE_RECORRENCIAS,
    queryFn: () => api.requisitar<ListaDto<RecorrenciaDto>>('/recorrencias'),
  });
}

/** Toda mutação muda fixos e os lançamentos gerados (e tudo o que deriva deles). */
function useMutacao<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([qc.invalidateQueries({ queryKey: CHAVE_RECORRENCIAS }), invalidarFinanceiro(qc)]),
  });
}

export function useCriarRecorrencia() {
  const api = useApi();
  return useMutacao((corpo: CorpoRecorrencia) =>
    api.requisitar<RecorrenciaDto>('/recorrencias', { metodo: 'POST', corpo }),
  );
}

export function useAtualizarRecorrencia() {
  const api = useApi();
  return useMutacao((v: { id: number; corpo: CorpoRecorrencia }) =>
    api.requisitar<RecorrenciaDto>(`/recorrencias/${v.id}`, { metodo: 'PUT', corpo: v.corpo }),
  );
}

export function usePausarRecorrencia() {
  const api = useApi();
  return useMutacao((id: number) => api.requisitar<void>(`/recorrencias/${id}/pausar`, { metodo: 'POST' }));
}

export function useRetomarRecorrencia() {
  const api = useApi();
  return useMutacao((id: number) => api.requisitar<void>(`/recorrencias/${id}/retomar`, { metodo: 'POST' }));
}

export function useEncerrarRecorrencia() {
  const api = useApi();
  return useMutacao((v: { id: number; fimCompetencia: string }) =>
    api.requisitar<void>(`/recorrencias/${v.id}/encerrar`, {
      metodo: 'POST',
      corpo: { fimCompetencia: v.fimCompetencia },
    }),
  );
}

export function useExcluirRecorrencia() {
  const api = useApi();
  return useMutacao((id: number) => api.requisitar<void>(`/recorrencias/${id}`, { metodo: 'DELETE' }));
}

export function usePreviaGeracao(competencia: string, habilitado: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVE_RECORRENCIAS, 'geracao', competencia],
    queryFn: () =>
      api.requisitar<PreviaGeracaoDto>(
        `/recorrencias/geracao?competencia=${encodeURIComponent(competencia)}`,
      ),
    enabled: habilitado,
  });
}

export function useGerarFixos() {
  const api = useApi();
  return useMutacao((competencia: string) =>
    api.requisitar<ResultadoGeracaoDto>('/recorrencias/geracao', { metodo: 'POST', corpo: { competencia } }),
  );
}

/** #5: sob `lancamentos` para ser invalidada por quem grava lançamento ou fixo. */
export function useSugestoesDeFixo() {
  const api = useApi();
  return useQuery({
    queryKey: ['lancamentos', 'sugestoes-fixo'],
    queryFn: () => api.requisitar<SugestoesDeFixoDto>('/recorrencias/sugestoes'),
  });
}
