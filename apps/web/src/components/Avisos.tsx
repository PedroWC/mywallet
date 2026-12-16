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
        className="pointer-events-none fixed inset-x-0 bottom-24 z-30 flex justify-center px-4"
      >
        {aviso && (
          <p
            key={aviso.n}
            className="flex items-center gap-2 rounded-xl border-l-4 border-emerald-700 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950 shadow-lg dark:border-emerald-400 dark:bg-emerald-950 dark:text-emerald-100"
          >
            <Icone nome="check" className="size-4" />
            {aviso.texto}
          </p>
        )}
      </div>
    </Contexto.Provider>
  );
}
