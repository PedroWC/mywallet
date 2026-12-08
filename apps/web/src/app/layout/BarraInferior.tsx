import type { Ref } from 'react';
import { NavLink } from 'react-router-dom';
import { textos } from '../../lib/textos';

const alvo = 'flex min-h-11 min-w-11 flex-1 items-center justify-center rounded-md px-2 text-sm';
const classeLink = ({ isActive }: { isActive: boolean }) =>
  `${alvo} ${isActive ? 'font-semibold underline underline-offset-4 text-teal-700 dark:text-teal-300' : 'text-slate-600 dark:text-slate-300'}`;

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
      className="fixed inset-x-0 bottom-0 flex items-center gap-1 border-t border-slate-200 bg-white px-2 pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-900"
    >
      <NavLink to="/mes" className={classeLink}>
        {textos.nav.mes}
      </NavLink>
      <NavLink to="/lancamentos" className={classeLink}>
        {textos.nav.lancamentos}
      </NavLink>
      <button
        ref={refNovo}
        type="button"
        aria-label={textos.nav.novo}
        onClick={onNovo}
        className="flex min-h-11 min-w-11 items-center justify-center rounded-full bg-teal-700 text-xl font-bold text-white dark:bg-teal-400 dark:text-slate-900"
      >
        <span aria-hidden="true">+</span>
      </button>
      <NavLink to="/faturas" className={classeLink}>
        {textos.nav.faturas}
      </NavLink>
      <NavLink to="/mais" className={classeLink}>
        {textos.nav.mais}
      </NavLink>
    </nav>
  );
}
