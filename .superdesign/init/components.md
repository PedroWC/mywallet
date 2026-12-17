# Components — Extrato (apps/web)

Stack: React 18 + Vite + React Router 7 + Tailwind CSS v4 (sem biblioteca de componentes; primitivos próprios). Ícones: SVG próprio (`Icone`, traço 2, 24x24). Textos em pt-BR centralizados em `lib/textos.ts`.

- `components/classes.ts` — strings de classe Tailwind para botões (primário, secundário, fantasma, perigo), link, select e superfície de cartão (CARTAO).
- `components/Aviso.tsx` — Aviso inline com tom erro/sucesso/info (borda esquerda + ícone).
- `components/Avisos.tsx` — Provedor de toast de sucesso (role=status) acima da barra inferior.
- `components/CampoTexto.tsx` — Input com rótulo e mensagem de erro. Props: rotulo, erro.
- `components/EstadoConsulta.tsx` — Estados carregando (esqueleto), erro (tentar de novo), vazio (borda tracejada) e conteúdo.
- `components/Icone.tsx` — Família única de ícones SVG; prop nome: NomeIcone.

### `apps/web/src/components/classes.ts`

```tsx
// O anel de foco vem da regra global em styles.css (cor por tema).
const BASE_BOTAO =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-base font-medium transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100';

export const BOTAO_PRIMARIO = `${BASE_BOTAO} bg-marca-700 text-white shadow-sm hover:bg-marca-800 active:bg-marca-900 dark:bg-marca-400 dark:text-slate-950 dark:hover:bg-marca-300 dark:active:bg-marca-200`;
export const BOTAO_SECUNDARIO = `${BASE_BOTAO} border border-slate-500 bg-white text-slate-900 hover:bg-slate-100 active:bg-slate-200 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 dark:active:bg-slate-700`;
export const BOTAO_FANTASMA = `${BASE_BOTAO} text-marca-800 hover:bg-marca-50 active:bg-marca-100 dark:text-marca-300 dark:hover:bg-slate-800 dark:active:bg-slate-700`;
export const BOTAO_PERIGO = `${BASE_BOTAO} bg-red-700 text-white shadow-sm hover:bg-red-800 active:bg-red-900 dark:bg-red-500 dark:text-slate-950 dark:hover:bg-red-400`;
export const LINK =
  'inline-flex min-h-11 items-center text-marca-800 underline underline-offset-2 hover:text-marca-900 dark:text-marca-300 dark:hover:text-marca-200';
export const CLASSE_SELECT =
  'min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-base text-slate-900 dark:border-slate-400 dark:bg-slate-900 dark:text-slate-100';
/** Superfície padrão de cartão. */
export const CARTAO =
  'rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800';
```

### `apps/web/src/components/Aviso.tsx`

```tsx
import type { ReactNode } from 'react';
import { Icone, type NomeIcone } from './Icone';

export type TomAviso = 'erro' | 'sucesso' | 'info';

const ESTILO: Record<TomAviso, { icone: NomeIcone; classe: string }> = {
  erro: {
    icone: 'alerta',
    classe: 'border-red-700 bg-red-50 text-red-900 dark:border-red-400 dark:bg-red-950 dark:text-red-100',
  },
  sucesso: {
    icone: 'check',
    classe:
      'border-emerald-700 bg-emerald-50 text-emerald-900 dark:border-emerald-400 dark:bg-emerald-950 dark:text-emerald-100',
  },
  info: {
    icone: 'info',
    classe: 'border-sky-700 bg-sky-50 text-sky-900 dark:border-sky-400 dark:bg-sky-950 dark:text-sky-100',
  },
};

/** Ícone + texto: a cor nunca é o único indicador do tom. */
export function Aviso({ tom, children }: { tom: TomAviso; children: ReactNode }) {
  const { icone, classe } = ESTILO[tom];
  return (
    <div
      role={tom === 'erro' ? 'alert' : 'status'}
      className={`flex items-start gap-2 rounded-lg border-l-4 p-3 text-sm ${classe}`}
    >
      <Icone nome={icone} className="mt-0.5 size-4" />
      <div>{children}</div>
    </div>
  );
}
```

### `apps/web/src/components/Avisos.tsx`

```tsx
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
```

### `apps/web/src/components/CampoTexto.tsx`

```tsx
import { forwardRef, type InputHTMLAttributes, useId } from 'react';

export interface CampoTextoProps extends InputHTMLAttributes<HTMLInputElement> {
  rotulo: string;
  erro?: string | undefined;
}

export const CampoTexto = forwardRef<HTMLInputElement, CampoTextoProps>(function CampoTexto(
  { rotulo, erro, id, className, ...resto },
  ref,
) {
  const gerado = useId();
  const idCampo = id ?? gerado;
  const idErro = `${idCampo}-erro`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={idCampo} className="text-sm font-medium">
        {rotulo}
      </label>
      <input
        {...resto}
        ref={ref}
        id={idCampo}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? idErro : undefined}
        className={`min-h-11 rounded-lg border bg-white px-3 text-base text-slate-900 dark:bg-slate-900 dark:text-slate-100 ${
          erro ? 'border-red-700 dark:border-red-400' : 'border-slate-500 dark:border-slate-400'
        } ${className ?? ''}`}
      />
      {erro && (
        <p id={idErro} role="alert" className="text-sm text-red-700 dark:text-red-400">
          {erro}
        </p>
      )}
    </div>
  );
});
```

### `apps/web/src/components/EstadoConsulta.tsx`

```tsx
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { textos } from '../lib/textos';
import { Aviso } from './Aviso';
import { BOTAO_SECUNDARIO } from './classes';
import { Icone } from './Icone';

function estaVazio(dados: unknown): boolean {
  if (Array.isArray(dados)) return dados.length === 0;
  if (dados && typeof dados === 'object' && 'itens' in dados && Array.isArray(dados.itens)) {
    return dados.itens.length === 0;
  }
  return false;
}

export interface EstadoConsultaProps {
  consulta: Pick<UseQueryResult<unknown>, 'isPending' | 'isError' | 'data' | 'refetch'>;
  vazio: { mensagem: string; acao?: ReactNode };
  children: ReactNode;
}

/** Carregando (esqueleto), erro (com nova tentativa), vazio e, por fim, o conteúdo. */
export function EstadoConsulta({ consulta, vazio, children }: EstadoConsultaProps) {
  if (consulta.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <span role="status" className="sr-only">
          {textos.estado.carregando}
        </span>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            aria-hidden="true"
            className="h-16 rounded-xl bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800"
          />
        ))}
      </div>
    );
  }
  if (consulta.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Aviso tom="erro">{textos.estado.erro}</Aviso>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={() => void consulta.refetch()}>
          {textos.estado.tentarDeNovo}
        </button>
      </div>
    );
  }
  if (estaVazio(consulta.data)) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-400 p-8 text-center dark:border-slate-600">
        <span className="flex size-12 items-center justify-center rounded-full bg-marca-50 text-marca-700 dark:bg-slate-800 dark:text-marca-300">
          <Icone nome="vazio" className="size-6" />
        </span>
        <p className="text-slate-700 dark:text-slate-300">{vazio.mensagem}</p>
        {vazio.acao}
      </div>
    );
  }
  return <>{children}</>;
}
```

### `apps/web/src/components/Icone.tsx`

```tsx
import type { ReactNode } from 'react';

/** Família única de ícones (traço 2, 24x24). Decorativos: o significado sempre vem também em texto. */
const CAMINHOS = {
  mes: (
    <>
      <rect x="3" y="4.5" width="18" height="16" rx="2.5" />
      <path d="M3 9.5h18M8 3v3M16 3v3" />
    </>
  ),
  lista: <path d="M8 6.5h12M8 12h12M8 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01" />,
  fatura: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
      <path d="M2.5 10h19M6.5 15h4" />
    </>
  ),
  mais: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  novo: <path d="M12 5v14M5 12h14" strokeWidth="2.5" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  fechar: <path d="M6 6l12 12M18 6L6 18" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  alerta: (
    <>
      <path d="M12 3.5l9.5 16.5h-19L12 3.5z" />
      <path d="M12 10v4.5M12 17.5h.01" />
    </>
  ),
  cadeado: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V8a4 4 0 018 0v2.5" />
    </>
  ),
  relogio: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  chevron: <path d="M9 5.5l6.5 6.5L9 18.5" />,
  voltar: <path d="M15 5.5L8.5 12l6.5 6.5" />,
  'seta-cima': <path d="M12 19V5M6 11l6-6 6 6" />,
  'seta-baixo': <path d="M12 5v14M6 13l6 6 6-6" />,
  pendente: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5M12 16h.01" />
    </>
  ),
  repetir: (
    <path d="M17 3l3 3-3 3M4 11V9.5A3.5 3.5 0 017.5 6H20M7 21l-3-3 3-3M20 13v1.5a3.5 3.5 0 01-3.5 3.5H4" />
  ),
  parcelas: (
    <>
      <rect x="3" y="3.5" width="18" height="6" rx="1.5" />
      <rect x="3" y="14.5" width="18" height="6" rx="1.5" />
    </>
  ),
  pessoas: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18 14.8c1.9.7 3.2 2.4 3.5 5.2" />
    </>
  ),
  reserva: (
    <>
      <path d="M4 10.5c0-3 3.6-5.5 8-5.5s8 2.5 8 5.5-3.6 5.5-8 5.5c-1 0-2-.1-2.9-.4L5 18v-3.3C4.4 13.7 4 12.2 4 10.5z" />
      <path d="M16 9.5h.01" />
    </>
  ),
  anual: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  cadastros: (
    <>
      <path d="M3.5 7.5l8.5-4 8.5 4-8.5 4-8.5-4z" />
      <path d="M3.5 12l8.5 4 8.5-4M3.5 16.5l8.5 4 8.5-4" />
    </>
  ),
  config: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
    </>
  ),
  admin: <path d="M12 3l8 3v5.5c0 4.5-3.2 8.2-8 9.5-4.8-1.3-8-5-8-9.5V6l8-3zM9 12l2.2 2.2L15.5 10" />,
  vazio: (
    <>
      <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
      <path d="M8 9h8M8 13h8M8 17h4" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type NomeIcone = keyof typeof CAMINHOS;

export function Icone({ nome, className = 'size-5' }: { nome: NomeIcone; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      {CAMINHOS[nome]}
    </svg>
  );
}
```
