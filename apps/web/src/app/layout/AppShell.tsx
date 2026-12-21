import { type Ref, useCallback, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ProvedorAvisos } from '../../components/Avisos';
import { BotaoModoDiscreto } from '../../components/BotaoModoDiscreto';
import { BotaoTema } from '../../components/BotaoTema';
import { ContextoCabecalho } from '../../components/CabecalhoSubpagina';
import { FaixaPendentes } from '../../features/lancamentos/FaixaPendentes';
import { useTelaLarga } from '../../lib/useTelaLarga';
import { ProvedorFolhaLancamento, useFolhaLancamento } from '../provedores';
import { BarraInferior } from './BarraInferior';
import { TrilhoLateral } from './TrilhoLateral';

/** Navegação única no DOM: trilho lateral a partir de 1024 px, barra inferior abaixo (ADR-17). */
function Navegacao({ refNovo }: { refNovo: Ref<HTMLButtonElement> }) {
  const { abrir } = useFolhaLancamento();
  const larga = useTelaLarga();
  return larga ? (
    <TrilhoLateral onNovo={() => abrir()} refNovo={refNovo} />
  ) : (
    <BarraInferior onNovo={() => abrir()} refNovo={refNovo} />
  );
}

/** Com a folha aberta o conteúdo atrás dela fica inerte (sem foco nem leitura por tecnologia assistiva). */
function Conteudo() {
  const { aberta } = useFolhaLancamento();
  // 9a/9b: Mês e Lançamentos usam a largura toda da tela larga (tabela); as demais telas ficam em coluna.
  const larga = ['/lancamentos', '/mes'].includes(useLocation().pathname);
  const inerte = aberta ? { inert: '' } : {};
  // Subpáginas com `CabecalhoSubpagina` levam o botão do modo discreto para o próprio cabeçalho.
  const [cabecalhos, setCabecalhos] = useState(0);
  const registrar = useCallback(() => {
    setCabecalhos((n) => n + 1);
    return () => setCabecalhos((n) => n - 1);
  }, []);
  const contexto = useMemo(() => ({ registrar }), [registrar]);
  return (
    <main className="min-w-0 flex-1 p-4 lg:px-8 lg:py-7 min-[1280px]:px-10" {...inerte}>
      <div className={`mx-auto ${larga ? 'max-w-3xl lg:max-w-[1180px]' : 'max-w-3xl'}`}>
        {cabecalhos === 0 && (
          <div className="flex justify-end gap-1">
            <BotaoTema />
            <BotaoModoDiscreto />
          </div>
        )}
        <FaixaPendentes />
        <ContextoCabecalho.Provider value={contexto}>
          <Outlet />
        </ContextoCabecalho.Provider>
      </div>
    </main>
  );
}

export function AppShell() {
  const refNovo = useRef<HTMLButtonElement>(null);
  const focarNovo = useCallback(() => refNovo.current?.focus(), []);
  return (
    <ProvedorAvisos>
      <ProvedorFolhaLancamento focoAoFechar={focarNovo}>
        <div className="min-h-dvh pb-36 lg:flex lg:pb-0">
          <Navegacao refNovo={refNovo} />
          <Conteudo />
        </div>
      </ProvedorFolhaLancamento>
    </ProvedorAvisos>
  );
}
