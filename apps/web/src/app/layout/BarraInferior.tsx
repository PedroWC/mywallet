import type { ReactNode, Ref } from 'react';
import { NavLink } from 'react-router-dom';
import { Icone, type NomeIcone } from '../../components/Icone';
import { textos } from '../../lib/textos';

const alvo =
  'group flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px]';

function ItemNav({ para, icone, children }: { para: string; icone: NomeIcone; children: ReactNode }) {
  return (
    <NavLink
      to={para}
      className={({ isActive }) => `${alvo} ${isActive ? 'font-semibold text-marca' : 'text-texto-2'}`}
    >
      {() => (
        <>
          <Icone nome={icone} className="size-6" />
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
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 mx-auto flex max-w-[406px] items-center gap-1 rounded-[22px] border border-linha bg-superficie p-1 shadow-[0_8px_24px_-12px_rgba(17,18,20,0.35)]"
    >
      <ItemNav para="/mes" icone="calendario">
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
        className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-marca text-sobre-marca transition-transform active:scale-95"
      >
        <Icone nome="novo" className="size-7" />
      </button>
      <ItemNav para="/faturas" icone="recibo">
        {textos.nav.faturas}
      </ItemNav>
      <ItemNav para="/mais" icone="mais">
        {textos.nav.mais}
      </ItemNav>
    </nav>
  );
}
