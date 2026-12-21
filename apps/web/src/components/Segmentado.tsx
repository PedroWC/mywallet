import { type KeyboardEvent, useRef } from 'react';
import { Icone, type NomeIcone } from './Icone';

/** Seletor segmentado no padrão ARIA tabs: a seleção acompanha o foco. O consumidor renderiza o `tabpanel`. */
export function Segmentado({
  rotulo,
  opcoes,
  valor,
  onChange,
  idPainel,
}: {
  rotulo: string;
  opcoes: { id: string; rotulo: string; icone?: NomeIcone }[];
  valor: string;
  onChange(id: string): void;
  idPainel: string;
}) {
  const botoes = useRef<(HTMLButtonElement | null)[]>([]);

  function ir(indice: number) {
    const alvo = opcoes[indice];
    if (!alvo) return;
    onChange(alvo.id);
    botoes.current[indice]?.focus();
  }

  function aoTeclar(e: KeyboardEvent, atual: number) {
    const ultimo = opcoes.length - 1;
    const destino: Record<string, number> = {
      ArrowRight: atual === ultimo ? 0 : atual + 1,
      ArrowLeft: atual === 0 ? ultimo : atual - 1,
      Home: 0,
      End: ultimo,
    };
    const i = destino[e.key];
    if (i === undefined) return;
    e.preventDefault();
    ir(i);
  }

  return (
    <div role="tablist" aria-label={rotulo} className="flex gap-1 rounded-full bg-superficie p-1">
      {opcoes.map((o, i) => {
        const ativa = o.id === valor;
        return (
          <button
            key={o.id}
            ref={(el) => {
              botoes.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={ativa}
            aria-controls={idPainel}
            tabIndex={ativa ? 0 : -1}
            onClick={() => onChange(o.id)}
            onKeyDown={(e) => aoTeclar(e, i)}
            className={`min-h-11 flex-1 rounded-full text-sm font-semibold transition-colors ${
              o.icone ? 'flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs' : 'px-4'
            } ${ativa ? 'bg-marca text-sobre-marca' : 'text-texto-2'}`}
          >
            {o.icone && <Icone nome={o.icone} className="size-5" />}
            {o.rotulo}
          </button>
        );
      })}
    </div>
  );
}
