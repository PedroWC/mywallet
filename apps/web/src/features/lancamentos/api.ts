import type {
  AbastecimentoEntrada,
  LancamentoDto,
  ListaDto,
  PadroesLancamentoDto,
  PaginaLancamentosDto,
  SugestaoEstabelecimentoDto,
  TipoLancamento,
} from '@extrato/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useArmazemLocal } from '../../lib/fila-offline/armazem-local';
import { CHAVES_CADASTRO, comCopiaLocal } from '../../lib/fila-offline/cadastros-locais';
import { hojeNoFuso } from '../../lib/formatadores';
import { invalidarFinanceiro } from '../../lib/invalidacao';
import { useApi } from '../auth/ProvedorSessao';

export const CHAVE_LANCAMENTOS = ['lancamentos'] as const;

/** Corpo enviado em POST/PUT `/lancamentos` (centavos; `competencia: null` = calculada pelo servidor). */
export interface CorpoLancamento {
  tipo: TipoLancamento;
  valor: number;
  estabelecimento: string;
  data: string;
  /** Nulo só no aporte à reserva (RN-RES-07). */
  meioPagamentoId: number | null;
  responsavelId: number;
  categoriaId: number | null;
  observacao: string | null;
  pagoComReserva: boolean;
  /** Omitida no PUT = mantém (RN-LAN-04/05); `null` = automática; `AAAA-MM` = manual. */
  competencia?: string | null;
  confirmarDuplicidade: boolean;
  confirmarConferido?: boolean;
  /** Abastecimento (F2): omitido = nada (POST) ou mantém (PUT); `null` = remove (PUT). */
  abastecimento?: AbastecimentoEntrada | null;
  /** T2-O3 #10: omitida = mantém a divisão (PUT) ou não divide (POST); `[]` = desfaz; 2+ partes = divide. */
  divisao?: { responsavelId: number; valor: number }[];
  /** #8: omitido = mantém (PUT) ou sem etiquetas (POST); `[]` = limpa. */
  etiquetaIds?: number[];
}

export function usePadroes() {
  const api = useApi();
  const local = useArmazemLocal();
  return useQuery({
    queryKey: [...CHAVE_LANCAMENTOS, 'padroes'],
    queryFn: async () => {
      const buscar = () => api.requisitar<PadroesLancamentoDto>('/lancamentos/padroes');
      if (!local) return buscar();
      const padroes = await comCopiaLocal({ ...local, chave: CHAVES_CADASTRO.padroes, buscar });
      // A cópia guarda o `hoje` da última carga; sem rede ele pode estar dias atrasado.
      return navigator.onLine === false ? { ...padroes, hoje: hojeNoFuso() } : padroes;
    },
    // Sem rede a consulta ainda roda e cai na cópia local (RF-LAN-13), em vez de ficar pausada.
    networkMode: 'always',
  });
}

function useAtrasado<T>(valor: T, ms: number): T {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    if (Object.is(valor, atrasado)) return;
    const t = setTimeout(() => setAtrasado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, atrasado, ms]);
  return atrasado;
}

/** HU-10: sugestões por prefixo (≥ 2 caracteres, debounce de 250 ms). */
export function useSugestoes(prefixo: string) {
  const api = useApi();
  const termo = useAtrasado(prefixo.trim(), 250);
  return useQuery({
    queryKey: [...CHAVE_LANCAMENTOS, 'sugestoes', termo],
    queryFn: () =>
      api.requisitar<ListaDto<SugestaoEstabelecimentoDto>>(
        `/lancamentos/sugestoes?prefixo=${encodeURIComponent(termo)}`,
      ),
    enabled: termo.length >= 2,
    staleTime: 30_000,
  });
}

export function useLancamento(id: number | null) {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVE_LANCAMENTOS, 'item', id],
    queryFn: () => api.requisitar<LancamentoDto>(`/lancamentos/${id}`),
    enabled: id !== null,
  });
}

/**
 * Salvar/excluir um lançamento muda a lista, o resumo do mês (S-04), os parcelamentos, a conferência
 * da fatura (vínculo e "não apareceu", RN-LAN-08) e o a receber.
 */
function useInvalidar() {
  const qc = useQueryClient();
  return () => invalidarFinanceiro(qc);
}

export function useCriarLancamento() {
  const api = useApi();
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (v: { corpo: CorpoLancamento; chave: string }) =>
      api.requisitar<LancamentoDto>('/lancamentos', {
        metodo: 'POST',
        corpo: v.corpo,
        cabecalhos: { 'Idempotency-Key': v.chave },
      }),
    onSuccess: invalidar,
  });
}

export function useAtualizarLancamento() {
  const api = useApi();
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (v: { id: number; corpo: CorpoLancamento }) =>
      api.requisitar<LancamentoDto>(`/lancamentos/${v.id}`, { metodo: 'PUT', corpo: v.corpo }),
    onSuccess: invalidar,
  });
}

export function useExcluirLancamento() {
  const api = useApi();
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (v: { id: number; confirmarConferido?: boolean }) =>
      api.requisitar<void>(`/lancamentos/${v.id}${v.confirmarConferido ? '?confirmarConferido=true' : ''}`, {
        metodo: 'DELETE',
      }),
    onSuccess: invalidar,
  });
}

/** HU-11 #5: desfaz a exclusão (vale 10 minutos, RN-LAN-13). */
export function useRestaurarLancamento() {
  const api = useApi();
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (id: number) =>
      api.requisitar<LancamentoDto>(`/lancamentos/${id}/restaurar`, { metodo: 'POST' }),
    onSuccess: invalidar,
  });
}

/** RF-LAN-14: classifica um lançamento sem categoria (sem confirmação de conferido). */
export function useClassificarLancamento() {
  const api = useApi();
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (v: { id: number; categoriaId: number }) =>
      api.requisitar<LancamentoDto>(`/lancamentos/${v.id}/categoria`, {
        metodo: 'PUT',
        corpo: { categoriaId: v.categoriaId },
      }),
    onSuccess: invalidar,
  });
}

export const TAMANHO_PAGINA = 50;

export interface FiltroLancamentos {
  /** Ausente = todas as competências (tela de pendentes). */
  competencia?: string | undefined;
  /** Dia exato (AAAA-MM-DD), vindo do calendário do Mês. */
  data?: string | undefined;
  meioId?: number | undefined;
  responsavelId?: number | undefined;
  categoriaId?: number | undefined;
  semCategoria?: boolean | undefined;
  tipo?: TipoLancamento | undefined;
  texto?: string | undefined;
  conferido?: boolean | undefined;
  etiquetaId?: number | undefined;
}

function consulta(f: FiltroLancamentos, pagina: number): string {
  const p = new URLSearchParams();
  if (f.competencia) p.set('competencia', f.competencia);
  if (f.data) p.set('data', f.data);
  if (f.meioId !== undefined) p.set('meioId', String(f.meioId));
  if (f.responsavelId !== undefined) p.set('responsavelId', String(f.responsavelId));
  if (f.categoriaId !== undefined) p.set('categoriaId', String(f.categoriaId));
  if (f.semCategoria) p.set('semCategoria', 'true');
  if (f.tipo !== undefined) p.set('tipo', f.tipo);
  if (f.texto) p.set('texto', f.texto);
  if (f.conferido !== undefined) p.set('conferido', String(f.conferido));
  if (f.etiquetaId !== undefined) p.set('etiquetaId', String(f.etiquetaId));
  p.set('pagina', String(pagina));
  p.set('tamanho', String(TAMANHO_PAGINA));
  return p.toString();
}

/** HU-12: lista paginada (50 por página); a próxima página existe enquanto `pagina * tamanho < total`. */
export function useLancamentos(filtro: FiltroLancamentos, habilitado = true) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: [...CHAVE_LANCAMENTOS, filtro],
    queryFn: ({ pageParam }) =>
      api.requisitar<PaginaLancamentosDto>(`/lancamentos?${consulta(filtro, pageParam)}`),
    initialPageParam: 1,
    getNextPageParam: (ultima) =>
      ultima.pagina * ultima.tamanho < ultima.total ? ultima.pagina + 1 : undefined,
    enabled: habilitado,
  });
}

/** RF-LAN-11: categoria e/ou responsável de vários lançamentos, tudo ou nada. */
export function useEditarEmLote() {
  const api = useApi();
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (v: {
      ids: number[];
      categoriaId?: number;
      responsavelId?: number;
      etiquetarComId?: number;
      removerEtiquetaId?: number;
    }) => api.requisitar<{ atualizados: number }>('/lancamentos/lote', { metodo: 'PUT', corpo: v }),
    onSuccess: invalidar,
  });
}
