import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Icone } from './Icone';

export interface OpcoesDeAviso {
  /** Botão no aviso (por exemplo, "Desfazer"); o aviso fica mais tempo na tela. */
  acao?: { rotulo: string; aoClicar(): void };
  duracaoMs?: number;
  /** `erro` troca o ícone e a borda; o padrão é sucesso. */
  tom?: 'sucesso' | 'erro';
}

interface ContextoAvisos {
  anunciar(mensagem: string, opcoes?: OpcoesDeAviso): void;
}

const Contexto = createContext<ContextoAvisos>({ anunciar: () => {} });

export const useAvisos = () => useContext(Contexto);

const DURACAO_MS = 4000;
const DURACAO_COM_ACAO_MS = 8000;

/** Região `role="status"` sempre presente: avisos de sucesso anunciados por leitores de tela. */
export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<{ texto: string; n: number; opcoes?: OpcoesDeAviso } | null>(null);
  // WCAG 2.2.1: com o foco ou o ponteiro no aviso o prazo para, e recomeça inteiro ao sair.
  const [emUso, setEmUso] = useState(false);
  const anunciar = useCallback((texto: string, opcoes?: OpcoesDeAviso) => {
    setEmUso(false);
    setAviso((a) => ({ texto, n: (a?.n ?? 0) + 1, ...(opcoes ? { opcoes } : {}) }));
  }, []);
  useEffect(() => {
    if (!aviso || emUso) return;
    const duracao = aviso.opcoes?.duracaoMs ?? (aviso.opcoes?.acao ? DURACAO_COM_ACAO_MS : DURACAO_MS);
    const t = setTimeout(() => setAviso(null), duracao);
    return () => clearTimeout(t);
  }, [aviso, emUso]);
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
            className={`flex items-center gap-2 rounded-xl border-l-4 ${aviso.opcoes?.tom === 'erro' ? 'border-perigo' : 'border-ok-texto'} bg-superficie px-4 py-3 text-sm font-medium text-texto shadow-lg`}
          >
            <Icone nome={aviso.opcoes?.tom === 'erro' ? 'alerta' : 'check'} className="size-4" />
            <span>{aviso.texto}</span>
            {aviso.opcoes?.acao && (
              <button
                type="button"
                onFocus={() => setEmUso(true)}
                onBlur={() => setEmUso(false)}
                onPointerEnter={() => setEmUso(true)}
                onPointerLeave={() => setEmUso(false)}
                onClick={() => {
                  aviso.opcoes?.acao?.aoClicar();
                  setAviso(null);
                }}
                className="pointer-events-auto ml-1 inline-flex min-h-11 items-center rounded-full px-3 font-semibold text-link hover:bg-fundo"
              >
                {aviso.opcoes.acao.rotulo}
              </button>
            )}
          </p>
        )}
      </div>
    </Contexto.Provider>
  );
}
