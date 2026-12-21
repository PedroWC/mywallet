import type { ReactNode } from 'react';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { textos } from '../../lib/textos';

/** Moldura das subrotas de Configurações: "‹ Configurações" no topo e a seção movida logo abaixo. */
export function SubpaginaConfiguracao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <CabecalhoSubpagina
        titulo={titulo}
        voltarPara="/mais/configuracoes"
        rotuloVoltar={textos.paginas.configuracoes}
      />
      {children}
    </section>
  );
}
