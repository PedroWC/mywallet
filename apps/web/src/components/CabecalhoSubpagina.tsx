import { createContext, useContext, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { textos } from '../lib/textos';
import { BotaoModoDiscreto } from './BotaoModoDiscreto';
import { BotaoTema } from './BotaoTema';
import { Icone } from './Icone';

/**
 * O `AppShell` desenha a linha do modo discreto nas telas de topo. Quando uma subpágina monta o
 * `CabecalhoSubpagina`, ele leva o botão para a própria linha e o shell cala a sua (uma linha só).
 */
export const ContextoCabecalho = createContext<{ registrar(): () => void }>({ registrar: () => () => {} });

/** "‹ <destino>" à esquerda e "Ocultar valores" à direita, na mesma linha, com o título (h1) logo abaixo. */
export function CabecalhoSubpagina({
  titulo,
  voltarPara,
  rotuloVoltar,
}: {
  titulo: string;
  voltarPara: string;
  rotuloVoltar: string;
}) {
  const { registrar } = useContext(ContextoCabecalho);
  useEffect(() => registrar(), [registrar]);
  return (
    <header className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <Link
          to={voltarPara}
          aria-label={textos.subpagina.voltarPara(rotuloVoltar)}
          className="inline-flex min-h-11 items-center gap-1 rounded-full pr-3 font-medium text-link hover:underline"
        >
          <Icone nome="voltar" className="size-5" />
          {rotuloVoltar}
        </Link>
        <div className="ml-auto flex gap-1">
          <BotaoTema />
          <BotaoModoDiscreto />
        </div>
      </div>
      <h1>{titulo}</h1>
    </header>
  );
}
