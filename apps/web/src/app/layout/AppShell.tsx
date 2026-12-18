import { type Ref, useCallback, useRef } from 'react';
import { Outlet } from 'react-router-dom';
import { ProvedorAvisos } from '../../components/Avisos';
import { FaixaPendentes } from '../../features/lancamentos/FaixaPendentes';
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
      <FaixaPendentes />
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
        <div className="mx-auto min-h-dvh max-w-3xl pb-36">
          <Conteudo />
          <Barra refNovo={refNovo} />
        </div>
      </ProvedorFolhaLancamento>
    </ProvedorAvisos>
  );
}
