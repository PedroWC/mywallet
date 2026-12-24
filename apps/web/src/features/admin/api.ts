import type {
  CobrancaAdminDto,
  ConfiguracaoCadastroDto,
  ConfiguracaoCobrancaDto,
  ConviteCriadoDto,
  ConviteDto,
  CupomDto,
  EntradaListaDeEsperaDto,
  EventoAuditoriaDto,
  FuncionalidadesDto,
  LiberacaoListaDeEsperaDto,
  LimitesDto,
  LimitesTokenDto,
  LinkRedefinicaoDto,
  ListaDto,
  MetricasDto,
  ModoCadastroDto,
  PaginaDeCobrancasDto,
  PaginaDto,
  PainelAdminDto,
  Papel,
  PlanoDto,
  StatusAssinaturaDto,
  StatusDaCobrancaDto,
  UsuarioAdminDto,
} from '@extrato/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../auth/ProvedorSessao';

export const TAMANHO_PAGINA_AUDITORIA = 20;

const CHAVES = {
  usuarios: ['admin', 'usuarios'],
  convites: ['admin', 'convites'],
  auditoria: ['admin', 'auditoria'],
  planos: ['admin', 'planos'],
  cadastro: ['admin', 'cadastro'],
  cobranca: ['admin', 'cobranca'],
  metricas: ['admin', 'metricas'],
} as const;

export function useUsuarios() {
  const api = useApi();
  return useQuery({
    queryKey: CHAVES.usuarios,
    queryFn: () => api.requisitar<ListaDto<UsuarioAdminDto>>('/admin/usuarios'),
  });
}

export function useMetricas() {
  const api = useApi();
  return useQuery({
    queryKey: CHAVES.metricas,
    queryFn: () => api.requisitar<MetricasDto>('/admin/metricas'),
  });
}

function useAcaoUsuario<V, R>(chave: readonly string[], fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: chave }),
        qc.invalidateQueries({ queryKey: CHAVES.auditoria }),
      ]),
  });
}

export function useBloquear() {
  const api = useApi();
  return useAcaoUsuario(CHAVES.usuarios, (id: string) =>
    api.requisitar<UsuarioAdminDto>(`/admin/usuarios/${id}/bloquear`, { metodo: 'POST' }),
  );
}

export function useDesbloquear() {
  const api = useApi();
  return useAcaoUsuario(CHAVES.usuarios, (id: string) =>
    api.requisitar<UsuarioAdminDto>(`/admin/usuarios/${id}/desbloquear`, { metodo: 'POST' }),
  );
}

export function useAlterarPapel() {
  const api = useApi();
  return useAcaoUsuario(CHAVES.usuarios, (v: { id: string; papel: Papel }) =>
    api.requisitar<UsuarioAdminDto>(`/admin/usuarios/${v.id}/papel`, {
      metodo: 'PUT',
      corpo: { papel: v.papel },
    }),
  );
}

export function useAjustarLimitesToken() {
  const api = useApi();
  return useAcaoUsuario(
    CHAVES.usuarios,
    (v: { id: string; porMinuto: number | null; porDia: number | null }) =>
      api.requisitar<LimitesTokenDto>(`/admin/usuarios/${v.id}/limites-token`, {
        metodo: 'PUT',
        corpo: { porMinuto: v.porMinuto, porDia: v.porDia },
      }),
  );
}

/**
 * `proprio`: o admin exclui a si mesmo; a sessão acaba, então nenhuma consulta é invalidada ou
 * refeita (o refetch receberia 401).
 */
export function useExcluirUsuario() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; email: string; proprio?: boolean }) =>
      api.requisitar<void>(`/admin/usuarios/${v.id}/excluir`, { metodo: 'POST', corpo: { email: v.email } }),
    onSuccess: (_r, v) => {
      if (v.proprio) return;
      return Promise.all([
        qc.invalidateQueries({ queryKey: CHAVES.usuarios }),
        qc.invalidateQueries({ queryKey: CHAVES.auditoria }),
      ]);
    },
  });
}

export function useLinkRedefinicao() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.requisitar<LinkRedefinicaoDto>(`/admin/usuarios/${id}/link-redefinicao`, { metodo: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVES.auditoria }),
  });
}

export function useConvites() {
  const api = useApi();
  return useQuery({
    queryKey: CHAVES.convites,
    queryFn: () => api.requisitar<ListaDto<ConviteDto>>('/admin/convites'),
  });
}

export function useCriarConvite() {
  const api = useApi();
  return useAcaoUsuario(CHAVES.convites, (corpo: { email: string; papel: Papel; validadeDias: number }) =>
    api.requisitar<ConviteCriadoDto>('/admin/convites', { metodo: 'POST', corpo }),
  );
}

export function useRevogarConvite() {
  const api = useApi();
  return useAcaoUsuario(CHAVES.convites, (id: string) =>
    api.requisitar<ConviteDto>(`/admin/convites/${id}/revogar`, { metodo: 'POST' }),
  );
}

export function useReemitirConvite() {
  const api = useApi();
  return useAcaoUsuario(CHAVES.convites, (v: { id: string; validadeDias: number }) =>
    api.requisitar<ConviteCriadoDto>(`/admin/convites/${v.id}/reemitir`, {
      metodo: 'POST',
      corpo: { validadeDias: v.validadeDias },
    }),
  );
}

export function useAuditoria(pagina: number) {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVES.auditoria, pagina],
    queryFn: () =>
      api.requisitar<PaginaDto<EventoAuditoriaDto>>(
        `/admin/auditoria?pagina=${pagina}&tamanho=${TAMANHO_PAGINA_AUDITORIA}`,
      ),
  });
}

/** 9c: painel operacional (só agregados). Com `dia`, os grupos de erro são só daquele dia. */
export function usePainelAdmin(dia: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: ['admin', 'painel', dia],
    queryFn: () => api.requisitar<PainelAdminDto>(`/admin/painel${dia ? `?dia=${dia}` : ''}`),
  });
}

export function usePlanos({ ativa = true }: { ativa?: boolean } = {}) {
  const api = useApi();
  return useQuery({
    enabled: ativa,
    queryKey: CHAVES.planos,
    queryFn: () => api.requisitar<ListaDto<PlanoDto>>('/admin/planos'),
  });
}

export function useAtualizarPlano() {
  const api = useApi();
  return useAcaoUsuario(
    CHAVES.planos,
    ({
      id,
      ...corpo
    }: {
      id: string;
      nome: string;
      ativo: boolean;
      padrao: boolean;
      limites: LimitesDto;
      funcionalidades: FuncionalidadesDto;
      precoMensalCentavos: number | null;
      motivo: string;
    }) => api.requisitar<PlanoDto>(`/admin/planos/${id}`, { metodo: 'PUT', corpo }),
  );
}

export function useAlterarAssinatura() {
  const api = useApi();
  return useAcaoUsuario(
    CHAVES.usuarios,
    (v: {
      id: string;
      planoId: number;
      status: StatusAssinaturaDto;
      limitesExtra: LimitesDto;
      cortesiaAte: string | null;
      motivo: string;
    }) =>
      api.requisitar<void>(`/admin/usuarios/${v.id}/assinatura`, {
        metodo: 'PUT',
        corpo: {
          planoId: v.planoId,
          status: v.status,
          limitesExtra: v.limitesExtra,
          cortesia: v.cortesiaAte ? { ate: v.cortesiaAte } : null,
          motivo: v.motivo,
        },
      }),
  );
}

/** T2-O6 (A2): modo, teto, contagens e o que falta para abrir. */
export function useConfiguracaoCadastro() {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVES.cadastro, 'configuracao'],
    queryFn: () => api.requisitar<ConfiguracaoCadastroDto>('/admin/cadastro'),
  });
}

export function useConfigurarCadastro() {
  const api = useApi();
  return useAcaoUsuario(CHAVES.cadastro, (corpo: { modo: ModoCadastroDto; limiteUsuarios: number | null }) =>
    api.requisitar<ConfiguracaoCadastroDto>('/admin/cadastro', { metodo: 'PUT', corpo }),
  );
}

export function useListaDeEspera() {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVES.cadastro, 'lista'],
    queryFn: () => api.requisitar<ListaDto<EntradaListaDeEsperaDto>>('/admin/lista-de-espera'),
  });
}

export function useLiberarLista() {
  const api = useApi();
  const qc = useQueryClient();
  const acao = useAcaoUsuario(CHAVES.cadastro, async (ids: string[]) => {
    const r = await api.requisitar<LiberacaoListaDeEsperaDto>('/admin/lista-de-espera/liberar', {
      metodo: 'POST',
      corpo: { ids },
    });
    void qc.invalidateQueries({ queryKey: CHAVES.convites });
    return r;
  });
  return acao;
}

/** T2-O7 (D-13): venda, teste, carência e o que falta para vender. */
export function useConfiguracaoCobranca() {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVES.cobranca, 'configuracao'],
    queryFn: () => api.requisitar<ConfiguracaoCobrancaDto>('/admin/cobranca'),
  });
}

export function useConfigurarCobranca() {
  const api = useApi();
  return useAcaoUsuario(
    CHAVES.cobranca,
    (corpo: { vendaAtiva: boolean; diasTeste: number; planoTesteId: number | null; diasCarencia: number }) =>
      api.requisitar<ConfiguracaoCobrancaDto>('/admin/cobranca', { metodo: 'PUT', corpo }),
  );
}

export function useCupons() {
  const api = useApi();
  return useQuery({
    queryKey: [...CHAVES.cobranca, 'cupons'],
    queryFn: () => api.requisitar<ListaDto<CupomDto>>('/admin/cupons'),
  });
}

export function useCriarCupom() {
  const api = useApi();
  return useAcaoUsuario(
    CHAVES.cobranca,
    (corpo: { codigo: string; dias: number; validoAte: string | null; maxUsos: number | null }) =>
      api.requisitar<CupomDto>('/admin/cupons', { metodo: 'POST', corpo }),
  );
}

export function useAlterarCupom() {
  const api = useApi();
  return useAcaoUsuario(CHAVES.cobranca, (v: { id: string; ativo: boolean }) =>
    api.requisitar<CupomDto>(`/admin/cupons/${v.id}`, { metodo: 'PATCH', corpo: { ativo: v.ativo } }),
  );
}

export function useCobrancasAdmin(status: StatusDaCobrancaDto | '') {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: [...CHAVES.cobranca, 'lista', status],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const busca = new URLSearchParams({
        ...(status ? { status } : {}),
        ...(pageParam ? { antesDe: pageParam } : {}),
      });
      return api.requisitar<PaginaDeCobrancasDto<CobrancaAdminDto>>(`/admin/cobrancas?${busca}`);
    },
    getNextPageParam: (p) => p.proximo,
  });
}

/** `chave`: a mesma em cada tentativa do mesmo registro, para um reenvio não contar dois meses. */
export function useRegistrarPagamento() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      usuarioId,
      chave,
      ...corpo
    }: {
      usuarioId: string;
      chave: string;
      planoId: number;
      valorCentavos: number;
      recebidoEm: string;
      observacao?: string;
    }) =>
      api.requisitar<CobrancaAdminDto>(`/admin/usuarios/${usuarioId}/pagamentos`, {
        metodo: 'POST',
        corpo,
        cabecalhos: { 'Idempotency-Key': chave },
      }),
    onSuccess: () =>
      Promise.all(
        [CHAVES.usuarios, CHAVES.cobranca, CHAVES.auditoria].map((queryKey) =>
          qc.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
