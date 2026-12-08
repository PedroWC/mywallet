import type { SugestaoEstabelecimentoDto } from '@extrato/shared';
import { textos } from '../../lib/textos';

/** HU-10: chips sob o estabelecimento. */
export function ChipsSugestao({
  sugestoes,
  onEscolher,
}: {
  sugestoes: SugestaoEstabelecimentoDto[];
  onEscolher(s: SugestaoEstabelecimentoDto): void;
}) {
  if (sugestoes.length === 0) return null;
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="sr-only">{textos.lancamento.sugestoes}</legend>
      <div className="flex flex-wrap gap-2">
        {sugestoes.map((s) => (
          <button
            key={s.estabelecimento}
            type="button"
            onClick={() => onEscolher(s)}
            className="min-h-11 rounded-full border border-slate-500 px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            {s.estabelecimento}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
