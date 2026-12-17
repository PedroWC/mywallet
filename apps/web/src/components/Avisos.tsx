import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Icone } from './Icone';

interface ContextoAvisos {
  anunciar(mensagem: string): void;
}

const Contexto = createContext<ContextoAvisos>({ anunciar: () => {} });

export const useAvisos = () => useContext(Contexto);

const DURACAO_MS = 4000;

/** Região `role="status"` sempre presente: avisos de sucesso anunciados por leitores de tela. */
export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<{ texto: string; n: number } | null>(null);
  const anunciar = useCallback((texto: string) => setAviso((a) => ({ texto, n: (a?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), DURACAO_MS);
    return () => clearTimeout(t);
  }, [aviso]);
  const valor = useMemo(() => ({ anunciar }), [anunciar]);
  return (
    <Contexto.Provider value={valor}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-28 z-30 flex justify-center px-4"
      >
        {aviso && (
          <p
            key={aviso.n}
            className="flex items-center gap-2 rounded-xl border-l-4 border-ok-texto bg-superficie px-4 py-3 text-sm font-medium text-texto shadow-lg"
          >
            <Icone nome="check" className="size-4" />
            {aviso.texto}
          </p>
        )}
      </div>
    </Contexto.Provider>
  );
}
