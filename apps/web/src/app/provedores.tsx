import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { ProvedorSessao } from '../features/auth/ProvedorSessao';
import { criarSessao, type Fetcher } from '../features/auth/sessao';
import { criarClienteApi } from '../lib/api';

export function Provedores({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  const [{ sessao, cliente }] = useState(() => {
    const f: Fetcher = (...a) => fetch(...a);
    const s = criarSessao(f);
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
