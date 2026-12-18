import type { ReactNode, Ref } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Icone, type NomeIcone } from '../../components/Icone';
import { useSessao } from '../../features/auth/ProvedorSessao';
import { textos } from '../../lib/textos';

const alvo =
  'group flex min-h-16 w-20 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium';

function ItemTrilho({
  para,
  icone,
  exceto,
  children,
}: {
  para: string;
  icone: NomeIcone;
  /** Prefixo de rota que pertence a outro item e não deve acender este. */
  exceto?: string;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  const cedido = exceto !== undefined && pathname.startsWith(exceto);
  return (
    <li>
      <NavLink
        to={para}
        className={({ isActive }) =>
          `${alvo} ${isActive && !cedido ? 'font-bold text-marca' : 'text-texto-2 hover:text-texto'}`
        }
      >
        {({ isActive: ativo }) => {
          const isActive = ativo && !cedido;
          return (
            <>
              <span
                className={`flex h-8 w-14 items-center justify-center rounded-full border ${
                  isActive ? 'border-linha bg-superficie' : 'border-transparent group-hover:bg-superficie'
                }`}
              >
                <Icone nome={icone} className="size-6" />
              </span>
              <span>{children}</span>
            </>
          );
        }}
      </NavLink>
    </li>
  );
}

/** Navegação do computador (≥ 1024 px): os mesmos destinos da barra inferior, em pé (ADR-17). */
export function TrilhoLateral({
  onNovo,
  refNovo,
}: {
  onNovo?: () => void;
  refNovo?: Ref<HTMLButtonElement>;
}) {
  const sessao = useSessao();
  const admin = sessao.status === 'autenticado' && sessao.usuario.papel === 'ADMIN';
  return (
    <aside className="sticky top-0 flex h-dvh w-22 shrink-0 flex-col items-center gap-5 border-r border-linha px-0 pt-5 pb-4">
      <nav aria-label={textos.nav.principal} className="flex min-h-0 flex-1 flex-col items-center gap-5">
        <button
          ref={refNovo}
          type="button"
          aria-label={textos.nav.novo}
          title={textos.nav.novo}
          onClick={onNovo}
          className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-marca text-sobre-marca transition-opacity hover:opacity-90"
        >
          <Icone nome="novo" className="size-7" />
        </button>
        <ul className="flex flex-col gap-1">
          <ItemTrilho para="/mes" icone="calendario">
            {textos.nav.mes}
          </ItemTrilho>
          <ItemTrilho para="/lancamentos" icone="lista">
            {textos.nav.lancamentos}
          </ItemTrilho>
          <ItemTrilho para="/faturas" icone="recibo">
            {textos.nav.faturas}
          </ItemTrilho>
          <ItemTrilho para="/mais" icone="mais" exceto="/mais/admin">
            {textos.nav.mais}
          </ItemTrilho>
        </ul>
        {admin && (
          <ul className="mt-auto flex flex-col gap-1">
            <ItemTrilho para="/mais/admin" icone="admin">
              {textos.paginas.admin}
            </ItemTrilho>
          </ul>
        )}
      </nav>
    </aside>
  );
}
