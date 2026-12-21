import { useTema } from '../lib/tema';
import { textos } from '../lib/textos';
import { Icone } from './Icone';

const ICONE = { auto: 'contraste', claro: 'sol', escuro: 'lua' } as const;

/** Um toque troca o tema: automático (sistema) → claro → escuro. A escolha persiste no aparelho. */
export function BotaoTema() {
  const { tema, alternar } = useTema();
  return (
    <button
      type="button"
      onClick={alternar}
      className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium text-texto-2 hover:text-texto"
    >
      <Icone nome={ICONE[tema]} className="size-5" />
      {textos.tema[tema]}
    </button>
  );
}
