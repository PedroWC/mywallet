import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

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
        className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex justify-center px-4"
      >
        {aviso && (
          <p
            key={aviso.n}
            className="flex gap-2 rounded-md border border-green-700 bg-green-50 px-3 py-2 text-sm text-green-900 dark:bg-green-950 dark:text-green-100"
          >
            <span aria-hidden="true">✓</span>
            {aviso.texto}
          </p>
        )}
      </div>
    </Contexto.Provider>
  );
}
