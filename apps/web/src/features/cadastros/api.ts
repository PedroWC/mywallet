import type {
  CategoriaDto,
  CategoriaEntrada,
  ListaDto,
  MeioPagamentoDto,
  MeioPagamentoEntrada,
  ResponsavelDto,
  TetoCategoriaDto,
  TetoCategoriaEntrada,
  VeiculoDto,
  VeiculoEntrada,
} from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useArmazemLocal } from '../../lib/fila-offline/armazem-local';
import { CHAVES_CADASTRO, comCopiaLocal } from '../../lib/fila-offline/cadastros-locais';
import { invalidarFinanceiro } from '../../lib/invalidacao';
import { useApi } from '../auth/ProvedorSessao';
import { CHAVE_RESUMO_MES } from '../mes/api';

export const CHAVE_TETOS = ['tetos'] as const;

export type Recurso = 'meios-pagamento' | 'responsaveis' | 'categorias' | 'veiculos';

const CHAVE_LOCAL: Record<Recurso, string> = {
  'meios-pagamento': CHAVES_CADASTRO.meios,
  responsaveis: CHAVES_CADASTRO.responsaveis,
  categorias: CHAVES_CADASTRO.categorias,
  veiculos: '',
};

function useLista<T>(recurso: Recurso, incluirInativos: boolean) {
  const api = useApi();
  const local = useArmazemLocal();
  // Só a lista de ativos alimenta a folha de lançamento; ela é a que ganha cópia local (RF-LAN-13).
  // Veículo não alimenta a folha offline (a fila só leva lançamento sem abastecimento na v1).
  const copiar = local !== null && !incluirInativos && CHAVE_LOCAL[recurso] !== '';
  return useQuery({
    queryKey: ['cadastros', recurso, incluirInativos],
    queryFn: () => {
      const buscar = () =>
        api.requisitar<ListaDto<T>>(`/${recurso}${incluirInativos ? '?incluirInativos=true' : ''}`);
      return copiar ? comCopiaLocal({ ...local, chave: CHAVE_LOCAL[recurso], buscar }) : buscar();
    },
    networkMode: copiar ? 'always' : 'online',
  });
}

export const useMeios = (incluirInativos: boolean) =>
  useLista<MeioPagamentoDto>('meios-pagamento', incluirInativos);
export const useResponsaveis = (incluirInativos: boolean) =>
  useLista<ResponsavelDto>('responsaveis', incluirInativos);
export const useVeiculos = (incluirInativos: boolean) => useLista<VeiculoDto>('veiculos', incluirInativos);
export const useCategorias = (incluirInativos: boolean) =>
  useLista<CategoriaDto>('categorias', incluirInativos);

/**
 * Toda mutação invalida a lista do recurso e tudo o que deriva dos lançamentos: nomes, inativos e o
 * fechamento do cartão aparecem no resumo do mês, no a receber, nas faturas e nas parcelas (M-08).
 */
function useMutacao<V, R>(recurso: Recurso, fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['cadastros', recurso] }),
        // A lista de tetos traz só as categorias ativas, com o nome delas.
        ...(recurso === 'categorias' ? [qc.invalidateQueries({ queryKey: CHAVE_TETOS })] : []),
        invalidarFinanceiro(qc),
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
export type { CategoriaEntrada, VeiculoEntrada };
export type ResponsavelEntrada = { nome: string };

export const useSalvarMeio = () => useSalvar<MeioEntrada, MeioPagamentoDto>('meios-pagamento');
export const useSalvarResponsavel = () => useSalvar<ResponsavelEntrada, ResponsavelDto>('responsaveis');
export const useSalvarVeiculo = () => useSalvar<VeiculoEntrada, VeiculoDto>('veiculos');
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

/** RN-TET: categorias ativas com o teto vigente hoje. Só consulta com o recurso ligado (RN-TET-01). */
export function useTetos(habilitada: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: CHAVE_TETOS,
    enabled: habilitada,
    queryFn: () => api.requisitar<ListaDto<TetoCategoriaDto>>('/tetos'),
  });
}

/** RN-TET-03: vale do mês atual em diante; `valor` nulo remove. */
export function useDefinirTeto() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ categoriaId, valor }: TetoCategoriaEntrada & { categoriaId: number }) =>
      api.requisitar<TetoCategoriaDto>(`/tetos/${categoriaId}`, { metodo: 'PUT', corpo: { valor } }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: CHAVE_TETOS }),
        qc.invalidateQueries({ queryKey: CHAVE_RESUMO_MES }),
      ]),
  });
}
