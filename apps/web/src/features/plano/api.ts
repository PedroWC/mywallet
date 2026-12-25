import type {
  ContratacaoDto,
  MeuPlanoDto,
  PagamentoEmConferenciaDto,
  PaginaDeCobrancasDto,
  PlanosPublicosDto,
  RecursoLimitadoDto,
} from '@extrato/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

/** B4: pede ao admin mais cota; só registra o pedido, sem cobrança. */
export function usePedirAmpliacao() {
  const api = useApi();
  return useMutation({
    mutationFn: (v: { recurso?: RecursoLimitadoDto }) =>
      api.requisitar<void>('/eu/plano/ampliacao', { metodo: 'POST', corpo: v }),
  });
}

const CHAVE_COBRANCAS = ['eu', 'cobrancas'] as const;

/** Sai do app para a página do Mercado Pago (objeto, para o teste observar). */
export const navegador = { ir: (url: string) => window.location.assign(url) };

/** Planos à venda (pública). Com a venda desligada vem sem plano nem preço (CA-X03). */
export function usePlanosPublicos({ ativa = true }: { ativa?: boolean } = {}) {
  const api = useApi();
  return useQuery({
    enabled: ativa,
    queryKey: ['planos'],
    queryFn: () => api.requisitar<PlanosPublicosDto>('/planos', { autenticado: false }),
  });
}

export function useMinhasCobrancas() {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: CHAVE_COBRANCAS,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.requisitar<PaginaDeCobrancasDto>(`/eu/cobrancas${pageParam ? `?antesDe=${pageParam}` : ''}`),
    getNextPageParam: (p) => p.proximo,
  });
}

/** Ação sobre a assinatura da própria pessoa; depois dela, plano e cobranças são lidos de novo. */
function useAcaoDaAssinatura<V, R>(fn: (api: ReturnType<typeof useApi>, v: V) => Promise<R>) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => fn(api, v),
    onSuccess: () =>
      Promise.all([CHAVE_MEU_PLANO, CHAVE_COBRANCAS].map((queryKey) => qc.invalidateQueries({ queryKey }))),
  });
}

export const useContratar = () =>
  useAcaoDaAssinatura((api, corpo: { planoId: number; meio: 'CARTAO' | 'PIX'; emailPagador?: string }) =>
    api.requisitar<ContratacaoDto>('/eu/assinatura/contratar', { metodo: 'POST', corpo }),
  );
export const useConferirPagamento = () =>
  useAcaoDaAssinatura((api, _: undefined) =>
    api.requisitar<PagamentoEmConferenciaDto>('/eu/assinatura/conferir', { metodo: 'POST' }),
  );
export const useCancelarRenovacao = () =>
  useAcaoDaAssinatura((api, _: undefined) =>
    api.requisitar<void>('/eu/assinatura/cancelar', { metodo: 'POST' }),
  );
export const useDesistir = () =>
  useAcaoDaAssinatura((api, _: undefined) =>
    api.requisitar<void>('/eu/assinatura/desistir', { metodo: 'POST' }),
  );
export const useAplicarCupom = () =>
  useAcaoDaAssinatura((api, corpo: { codigo: string }) =>
    api.requisitar<void>('/eu/cupom', { metodo: 'POST', corpo }),
  );
