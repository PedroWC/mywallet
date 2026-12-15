import { type ConferenciaDto, formatarBRL, type StatusItemFatura } from '@extrato/shared';
import { Aviso } from '../../components/Aviso';
import { textos } from '../../lib/textos';
import { ORDEM_STATUS_ITEM, ROTULO_STATUS_ITEM } from './rotulos';

const T = textos.conferencia;

export type FiltroStatus = StatusItemFatura | 'TODOS';

interface Props {
  conferencia: ConferenciaDto;
  filtro: FiltroStatus;
  onFiltro(f: FiltroStatus): void;
}

/** Topo da S-12: totais, alerta da soma e chips de status (HU-19 #7). */
export function ResumoConferencia({ conferencia, filtro, onFiltro }: Props) {
  const { fatura, contagem } = conferencia;
  const chips = ORDEM_STATUS_ITEM.filter((s) => contagem[s] > 0);
  return (
    <>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
        <dt>{T.totalFatura}</dt>
        <dd className="text-right font-medium">{formatarBRL(fatura.totalFatura)}</dd>
        <dt>{T.totalLancado}</dt>
        <dd className="text-right font-medium">{formatarBRL(fatura.totalLancado)}</dd>
        <dt>{T.diferenca}</dt>
        <dd className="text-right font-medium">{formatarBRL(fatura.diferenca)}</dd>
      </dl>
      {fatura.diferencaExtracao !== 0 && (
        <Aviso tom="info">{T.somaDiferente(formatarBRL(Math.abs(fatura.diferencaExtracao)))}</Aviso>
      )}
      <fieldset data-chips-status className="flex flex-wrap gap-2">
        <legend className="sr-only">{T.filtros}</legend>
        {(
          [['TODOS', T.todos], ...chips.map((s) => [s, T.chip(ROTULO_STATUS_ITEM[s], contagem[s])])] as const
        ).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={filtro === valor}
            onClick={() => onFiltro(valor as FiltroStatus)}
            className={`min-h-11 rounded-full border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
              filtro === valor
                ? 'border-blue-700 bg-blue-700 font-medium text-white'
                : 'border-slate-500 bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100'
            }`}
          >
            {rotulo}
          </button>
        ))}
      </fieldset>
    </>
  );
}
