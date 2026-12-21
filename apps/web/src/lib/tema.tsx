import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/** Chave da escolha no aparelho. É preferência de tela, não dado financeiro nem credencial (ADR-09 só vale para tokens). */
export const CHAVE_TEMA = 'extrato.tema';

export type Tema = 'auto' | 'claro' | 'escuro';
const ORDEM: Tema[] = ['auto', 'claro', 'escuro'];
const COR_BARRA = { claro: '#FBF8F3', escuro: '#111214' } as const;

type Contexto = { tema: Tema; alternar(): void };
const TemaContexto = createContext<Contexto>({ tema: 'auto', alternar: () => {} });

function ler(): Tema {
  try {
    const salvo = window.localStorage.getItem(CHAVE_TEMA);
    return salvo === 'claro' || salvo === 'escuro' ? salvo : 'auto';
  } catch {
    return 'auto';
  }
}

/** `auto` não força nada: o CSS segue `prefers-color-scheme`. Claro e escuro forçam via `data-tema` no `<html>`. */
function aplicar(tema: Tema) {
  const raiz = document.documentElement;
  if (tema === 'auto') raiz.removeAttribute('data-tema');
  else raiz.setAttribute('data-tema', tema);
  // As duas metas `theme-color` do index.html dependem do sistema; forçado, uma só vale.
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  metas.forEach((m) => {
    if (tema === 'auto') {
      const original = m.dataset.original;
      if (original !== undefined) m.setAttribute('content', original);
      return;
    }
    if (m.dataset.original === undefined) m.dataset.original = m.getAttribute('content') ?? '';
    m.setAttribute('content', COR_BARRA[tema]);
  });
}

/** Tema do app: automático (sistema), claro ou escuro; a escolha persiste no aparelho. */
export function ProvedorTema({ children }: { children: ReactNode }) {
  const [tema, setTema] = useState<Tema>(ler);
  useEffect(() => aplicar(tema), [tema]);
  const alternar = useCallback(() => {
    setTema((atual) => {
      const novo = ORDEM[(ORDEM.indexOf(atual) + 1) % ORDEM.length] ?? 'auto';
      try {
        window.localStorage.setItem(CHAVE_TEMA, novo);
      } catch {
        // Sem armazenamento (modo privado): vale só nesta sessão.
      }
      return novo;
    });
  }, []);
  const valor = useMemo(() => ({ tema, alternar }), [tema, alternar]);
  return <TemaContexto.Provider value={valor}>{children}</TemaContexto.Provider>;
}

export function useTema(): Contexto {
  return useContext(TemaContexto);
}
