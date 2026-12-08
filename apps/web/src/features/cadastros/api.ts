import type {
  CategoriaDto,
  CategoriaEntrada,
  ListaDto,
  MeioPagamentoDto,
  MeioPagamentoEntrada,
  ResponsavelDto,
} from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';

export type Recurso = 'meios-pagamento' | 'responsaveis' | 'categorias';

function useLista<T>(recurso: Recurso, incluirInativos: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: ['cadastros', recurso, incluirInativos],
    queryFn: () =>
      api.requisitar<ListaDto<T>>(`/${recurso}${incluirInativos ? '?incluirInativos=true' : ''}`),
  });
}

export const useMeios = (incluirInativos: boolean) =>
  useLista<MeioPagamentoDto>('meios-pagamento', incluirInativos);
export const useResponsaveis = (incluirInativos: boolean) =>
  useLista<ResponsavelDto>('responsaveis', incluirInativos);
export const useCategorias = (incluirInativos: boolean) =>
  useLista<CategoriaDto>('categorias', incluirInativos);

/** Toda mutação invalida a lista do recurso e os lançamentos (que exibem nomes e inativos). */
function useMutacao<V, R>(recurso: Recurso, fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['cadastros', recurso] }),
        qc.invalidateQueries({ queryKey: ['lancamentos'] }),
      ]),
  });
}

export interface SalvarVars<E> {
  id?: number | undefined;
  corpo: E;
}

function useSalvar<E, R>(recurso: Recurso) {
  const api = useApi();
  return useMutacao(recurso, (v: SalvarVars<E>) =>
    v.id === undefined
      ? api.requisitar<R>(`/${recurso}`, { metodo: 'POST', corpo: v.corpo })
      : api.requisitar<R>(`/${recurso}/${v.id}`, { metodo: 'PUT', corpo: v.corpo }),
  );
}

export type MeioEntrada = MeioPagamentoEntrada;
export type { CategoriaEntrada };
export type ResponsavelEntrada = { nome: string };

export const useSalvarMeio = () => useSalvar<MeioEntrada, MeioPagamentoDto>('meios-pagamento');
export const useSalvarResponsavel = () => useSalvar<ResponsavelEntrada, ResponsavelDto>('responsaveis');
export const useSalvarCategoria = () => useSalvar<CategoriaEntrada, CategoriaDto>('categorias');

export function useAlterarAtivo(recurso: Recurso) {
  const api = useApi();
  return useMutacao(recurso, (v: { id: number; ativo: boolean }) =>
    api.requisitar<unknown>(`/${recurso}/${v.id}/${v.ativo ? 'reativar' : 'inativar'}`, { metodo: 'POST' }),
  );
}

export function useExcluir(recurso: Recurso) {
  const api = useApi();
  return useMutacao(recurso, (id: number) => api.requisitar<void>(`/${recurso}/${id}`, { metodo: 'DELETE' }));
}
