import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createContext,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BrowserRouter } from 'react-router-dom';
import { ProvedorSessao } from '../features/auth/ProvedorSessao';
import { criarSessao } from '../features/auth/sessao';
import { criarClienteApi } from '../lib/api';
import type { Fetcher } from '../lib/fetcher';

export function Provedores({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  const [{ sessao, cliente }] = useState(() => {
    const f: Fetcher = (...a) => fetch(...a);
    const s = criarSessao(f, '/api/v1', () => client.clear());
    return { sessao: s, cliente: criarClienteApi(s, f) };
  });
  return (
    <QueryClientProvider client={client}>
      <ProvedorSessao sessao={sessao} cliente={cliente}>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          {children}
        </BrowserRouter>
      </ProvedorSessao>
    </QueryClientProvider>
  );
}

const FolhaLancamento = lazy(() =>
  import('../features/lancamentos/FolhaLancamento').then((m) => ({ default: m.FolhaLancamento })),
);

interface ContextoFolha {
  abrir(): void;
  /** A folha está aberta: o conteúdo atrás dela fica inerte. */
  aberta: boolean;
}

const ContextoFolhaLancamento = createContext<ContextoFolha>({ abrir: () => {}, aberta: false });

/** Abre a folha S-05 de qualquer tela autenticada. */
export const useFolhaLancamento = () => useContext(ContextoFolhaLancamento);

/**
 * Estado da folha de lançamento rápido. Ao fechar, devolve o foco a quem a abriu
 * (ou a `focoAoFechar`, quando a origem não é um elemento focável).
 */
export function ProvedorFolhaLancamento({
  children,
  focoAoFechar,
}: {
  children: ReactNode;
  focoAoFechar?(): void;
}) {
  const [aberta, setAberta] = useState(false);
  const origem = useRef<HTMLElement | null>(null);
  const abrir = useCallback(() => {
    const ativo = document.activeElement;
    origem.current = ativo instanceof HTMLElement && ativo !== document.body ? ativo : null;
    setAberta(true);
  }, []);
  const devolverFoco = useRef(false);
  const fechar = useCallback(() => {
    devolverFoco.current = true;
    setAberta(false);
  }, []);
  // O foco só volta depois que o fundo deixou de ser inerte (um elemento `inert` não recebe foco).
  useEffect(() => {
    if (aberta || !devolverFoco.current) return;
    devolverFoco.current = false;
    const o = origem.current;
    if (o?.isConnected) o.focus();
    else focoAoFechar?.();
  }, [aberta, focoAoFechar]);
  const valor = useMemo(() => ({ abrir, aberta }), [abrir, aberta]);
  return (
    <ContextoFolhaLancamento.Provider value={valor}>
      {children}
      {aberta && (
        <Suspense fallback={null}>
          <FolhaLancamento onFechar={fechar} />
        </Suspense>
      )}
    </ContextoFolhaLancamento.Provider>
  );
}
