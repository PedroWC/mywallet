import type {
  LancamentoDto,
  ListaDto,
  PadroesLancamentoDto,
  SugestaoEstabelecimentoDto,
  TipoLancamento,
} from '@extrato/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useApi } from '../auth/ProvedorSessao';

export const CHAVE_LANCAMENTOS = ['lancamentos'] as const;

/** Corpo enviado em POST/PUT `/lancamentos` (centavos; `competencia: null` = calculada pelo servidor). */
export interface CorpoLancamento {
  tipo: TipoLancamento;
  valor: number;
  estabelecimento: string;
  data: string;
  meioPagamentoId: number;
  responsavelId: number;
  categoriaId: number | null;
  observacao: string | null;
  pagoComReserva: boolean;
  competencia: string | null;
  confirmarDuplicidade: boolean;
  confirmarConferido?: boolean;
}

export function usePadroes() {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVE_LANCAMENTOS, 'padroes'],
    queryFn: () => api.requisitar<PadroesLancamentoDto>('/lancamentos/padroes'),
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

function useInvalidar() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: CHAVE_LANCAMENTOS });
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
