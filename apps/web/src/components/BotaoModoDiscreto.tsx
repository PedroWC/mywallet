import { useModoDiscreto } from '../lib/modo-discreto';
import { textos } from '../lib/textos';
import { Icone } from './Icone';

/** #4: um toque oculta ou mostra todos os valores da interface (para abrir o app em público). */
export function BotaoModoDiscreto() {
  const { oculto, alternar } = useModoDiscreto();
  const T = textos.modoDiscreto;
  return (
    <button
      type="button"
      aria-pressed={oculto}
      onClick={alternar}
      className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium text-texto-2 hover:text-texto"
    >
      <Icone nome={oculto ? 'olhoOculto' : 'olho'} className="size-5" />
      {oculto ? T.mostrar : T.ocultar}
    </button>
  );
}
