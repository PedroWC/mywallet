import { createContext, type ReactNode, useContext, useEffect, useSyncExternalStore } from 'react';
import type { ClienteApi } from '../../lib/api';
import type { EstadoSessao, Sessao } from './sessao';

interface Contexto {
  sessao: Sessao;
  cliente: ClienteApi;
}

const Ctx = createContext<Contexto | null>(null);

function useContexto(): Contexto {
  const c = useContext(Ctx);
  if (!c) throw new Error('ProvedorSessao ausente');
  return c;
}

export function ProvedorSessao({ sessao, cliente, children }: Contexto & { children: ReactNode }) {
  useEffect(() => {
    // Restaura a sessão a partir do cookie de refresh (single-flight, então StrictMode é seguro).
    if (sessao.obter().status === 'carregando') void sessao.renovar();
  }, [sessao]);
  return <Ctx.Provider value={{ sessao, cliente }}>{children}</Ctx.Provider>;
}

export function useSessao(): EstadoSessao {
  const { sessao } = useContexto();
  return useSyncExternalStore(sessao.assinar, sessao.obter);
}

export function useControleSessao(): Sessao {
  return useContexto().sessao;
}

export function useApi(): ClienteApi {
  return useContexto().cliente;
}
