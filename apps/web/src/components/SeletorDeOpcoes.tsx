import { type KeyboardEvent, useRef } from 'react';
import { Icone, type NomeIcone } from './Icone';

export interface OpcaoDeSeletor<T extends string> {
  id: T;
  rotulo: string;
  icone?: NomeIcone;
  descricao?: string;
}

/**
 * Escolha de uma opção entre poucas (até uns 6), no lugar de um `<select>`. Padrão ARIA `radiogroup`:
 * uma parada de Tab, setas, Home e End movem a seleção junto com o foco. Quebra de linha em tela estreita.
 */
export function SeletorDeOpcoes<T extends string>({
  rotulo,
  opcoes,
  valor,
  onChange,
  idErro,
}: {
  rotulo: string;
  opcoes: OpcaoDeSeletor<T>[];
  valor: T;
  onChange(id: T): void;
  /** `id` da mensagem de erro do campo, ligada ao grupo por `aria-describedby`. */
  idErro?: string;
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
      ArrowDown: atual === ultimo ? 0 : atual + 1,
      ArrowLeft: atual === 0 ? ultimo : atual - 1,
      ArrowUp: atual === 0 ? ultimo : atual - 1,
      Home: 0,
      End: ultimo,
    };
    const i = destino[e.key];
    if (i === undefined) return;
    e.preventDefault();
    ir(i);
  }

  // Sem nenhuma escolhida, a primeira opção é a parada de Tab (senão o grupo ficaria fora do teclado).
  const algumaAtiva = opcoes.some((o) => o.id === valor);
  return (
    <div
      role="radiogroup"
      aria-label={rotulo}
      {...(idErro ? { 'aria-describedby': idErro } : {})}
      className="flex flex-wrap gap-2"
    >
      {opcoes.map((o, i) => {
        const ativa = o.id === valor;
        return (
          // biome-ignore lint/a11y/useSemanticElements: pílula estilizada com navegação por setas (padrão radiogroup)
          <button
            key={o.id}
            ref={(el) => {
              botoes.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={ativa}
            tabIndex={ativa || (!algumaAtiva && i === 0) ? 0 : -1}
            onClick={() => onChange(o.id)}
            onKeyDown={(e) => aoTeclar(e, i)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${
              ativa
                ? 'border-marca bg-marca text-sobre-marca'
                : 'border-campo bg-superficie text-texto hover:bg-fundo'
            }`}
          >
            {o.icone && <Icone nome={o.icone} className="size-4" />}
            <span className="flex flex-col items-start text-left leading-tight">
              {o.rotulo}
              {o.descricao && <span className="text-xs font-normal opacity-80">{o.descricao}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
