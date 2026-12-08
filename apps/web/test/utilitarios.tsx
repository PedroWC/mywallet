import type { SessaoDto } from '@extrato/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { Rotas } from '../src/app/rotas';
import { ProvedorSessao } from '../src/features/auth/ProvedorSessao';
import { criarSessao, type Sessao } from '../src/features/auth/sessao';
import { criarClienteApi } from '../src/lib/api';
import type { Fetcher } from '../src/lib/fetcher';

export function respostaJson(status: number, corpo?: unknown): Response {
  if (corpo === undefined) return new Response(null, { status });
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function respostaProblema(
  status: number,
  code: string,
  detail: string,
  extra: Record<string, unknown> = {},
): Response {
  return new Response(
    JSON.stringify({ type: 'about:blank', title: code, status, code, detail, request_id: 'req-1', ...extra }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

export type RotasFalsas = Record<string, (req: Request) => Response | Promise<Response>>;

export interface FetchFalso {
  fetch: Fetcher;
  chamadas: Request[];
}

/** Chave: `'POST /api/v1/auth/login'` (método + caminho, sem query). */
export function criarFetchFalso(rotas: RotasFalsas): FetchFalso {
  const chamadas: Request[] = [];
  const f = async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(new URL(String(entrada), 'http://localhost'), init);
    chamadas.push(req);
    const chave = `${req.method} ${new URL(req.url).pathname}`;
    const tratador = rotas[chave];
    if (!tratador) return respostaProblema(404, 'RECURSO_NAO_ENCONTRADO', `sem rota falsa: ${chave}`);
    return tratador(req);
  };
  return { fetch: f, chamadas };
}

export interface OpcoesRender {
  rota?: string | { pathname: string; state?: unknown };
  fetch: Fetcher;
  /** `undefined`: carregando (refresh inicial); `null`: anônimo; DTO: autenticado. */
  sessaoInicial?: SessaoDto | null;
}

export function renderizarComApp(ui: ReactElement | undefined, opcoes: OpcoesRender) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const sessao: Sessao = criarSessao(opcoes.fetch, '/api/v1', () => queryClient.clear());
  if (opcoes.sessaoInicial) sessao.definir(opcoes.sessaoInicial);
  else if (opcoes.sessaoInicial === null) sessao.limpar();
  const cliente = criarClienteApi(sessao, opcoes.fetch);
  const resultado = render(
    <QueryClientProvider client={queryClient}>
      <ProvedorSessao sessao={sessao} cliente={cliente}>
        <MemoryRouter
          initialEntries={[opcoes.rota ?? '/']}
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          {ui ?? <Rotas />}
        </MemoryRouter>
      </ProvedorSessao>
    </QueryClientProvider>,
  );
  return { ...resultado, sessao, cliente, queryClient };
}

export function sessaoDto(papel: 'ADMIN' | 'USER', accessToken = 't1'): SessaoDto {
  return {
    accessToken,
    expiraEm: '2026-12-07T12:15:00Z',
    usuario: { id: '1', nome: 'Ana', email: 'ana@exemplo.com', papel },
  };
}
