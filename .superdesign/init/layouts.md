# Layouts — Extrato

App mobile-first: conteúdo em coluna `max-w-3xl` com `p-4`, sem header global (cada página tem seu próprio cabeçalho). Navegação por barra inferior fixa com 4 abas (Mês, Lançamentos, Faturas, Mais) e um botão circular central "+" (Novo lançamento) que abre uma folha (bottom sheet).

### `apps/web/src/app/layout/AppShell.tsx`

```tsx
import { type Ref, useCallback, useRef } from 'react';
import { Outlet } from 'react-router-dom';
import { ProvedorAvisos } from '../../components/Avisos';
import { ProvedorFolhaLancamento, useFolhaLancamento } from '../provedores';
import { BarraInferior } from './BarraInferior';

function Barra({ refNovo }: { refNovo: Ref<HTMLButtonElement> }) {
  const { abrir } = useFolhaLancamento();
  return <BarraInferior onNovo={() => abrir()} refNovo={refNovo} />;
}

/** Com a folha aberta o conteúdo atrás dela fica inerte (sem foco nem leitura por tecnologia assistiva). */
function Conteudo() {
  const { aberta } = useFolhaLancamento();
  const inerte = aberta ? { inert: '' } : {};
  return (
    <main className="p-4" {...inerte}>
      <Outlet />
    </main>
  );
}

export function AppShell() {
  const refNovo = useRef<HTMLButtonElement>(null);
  const focarNovo = useCallback(() => refNovo.current?.focus(), []);
  return (
    <ProvedorAvisos>
      <ProvedorFolhaLancamento focoAoFechar={focarNovo}>
        <div className="mx-auto min-h-dvh max-w-3xl pb-24">
          <Conteudo />
          <Barra refNovo={refNovo} />
        </div>
      </ProvedorFolhaLancamento>
    </ProvedorAvisos>
  );
}
```

### `apps/web/src/app/layout/BarraInferior.tsx`

```tsx
import type { ReactNode, Ref } from 'react';
import { NavLink } from 'react-router-dom';
import { Icone, type NomeIcone } from '../../components/Icone';
import { textos } from '../../lib/textos';

const alvo =
  'group flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-xs';

function ItemNav({ para, icone, children }: { para: string; icone: NomeIcone; children: ReactNode }) {
  return (
    <NavLink
      to={para}
      className={({ isActive }) =>
        `${alvo} ${isActive ? 'font-semibold text-marca-800 dark:text-marca-300' : 'text-slate-600 dark:text-slate-300'}`
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
              isActive ? 'bg-marca-100 dark:bg-slate-800' : ''
            }`}
          >
            <Icone nome={icone} className="size-6" />
          </span>
          <span>{children}</span>
        </>
      )}
    </NavLink>
  );
}

export function BarraInferior({
  onNovo,
  refNovo,
}: {
  onNovo?: () => void;
  refNovo?: Ref<HTMLButtonElement>;
}) {
  return (
    <nav
      aria-label={textos.nav.principal}
      className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-1 border-t border-slate-200 bg-white/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/95"
    >
      <ItemNav para="/mes" icone="mes">
        {textos.nav.mes}
      </ItemNav>
      <ItemNav para="/lancamentos" icone="lista">
        {textos.nav.lancamentos}
      </ItemNav>
      <button
        ref={refNovo}
        type="button"
        aria-label={textos.nav.novo}
        onClick={onNovo}
        className="-mt-6 flex size-14 shrink-0 items-center justify-center rounded-full bg-marca-700 text-white shadow-lg ring-4 ring-slate-50 transition-transform active:scale-95 dark:bg-marca-400 dark:text-slate-950 dark:ring-slate-950"
      >
        <Icone nome="novo" className="size-7" />
      </button>
      <ItemNav para="/faturas" icone="fatura">
        {textos.nav.faturas}
      </ItemNav>
      <ItemNav para="/mais" icone="mais">
        {textos.nav.mais}
      </ItemNav>
    </nav>
  );
}
```
