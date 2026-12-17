import type { TeclaValor } from '@extrato/shared';
import { textos } from '../../lib/textos';

const TECLAS: TeclaValor[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'];

const ROTULO: Partial<Record<TeclaValor, string>> = {
  ',': textos.lancamento.teclas.virgula,
  '⌫': textos.lancamento.teclas.apagar,
};

/** Teclado de valor de S-05: 12 alvos ≥ 44 px. */
export function TecladoValor({ onTecla }: { onTecla(t: TeclaValor): void }) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="sr-only">{textos.lancamento.teclado}</legend>
      <div className="grid grid-cols-3 gap-2">
        {TECLAS.map((t) => (
          <button
            key={t}
            type="button"
            aria-label={ROTULO[t]}
            // Não rouba o foco do campo em uso (ex.: estabelecimento) ao tocar.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onTecla(t)}
            className="min-h-14 rounded-xl bg-fundo font-mono text-xl text-texto transition-colors active:bg-linha"
          >
            {t}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
