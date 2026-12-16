import { type ConferenciaDto, formatarBRL, type StatusItemFatura } from '@extrato/shared';
import { Aviso } from '../../components/Aviso';
import { CARTAO } from '../../components/classes';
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
      <dl className={`${CARTAO} grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 p-4`}>
        <dt>{T.totalFatura}</dt>
        <dd className="text-right font-medium tabular-nums">{formatarBRL(fatura.totalFatura)}</dd>
        <dt>{T.totalLancado}</dt>
        <dd className="text-right font-medium tabular-nums">{formatarBRL(fatura.totalLancado)}</dd>
        <dt className="border-t border-slate-200 pt-1 font-semibold dark:border-slate-800">{T.diferenca}</dt>
        <dd
          className={`border-t border-slate-200 pt-1 text-right text-lg font-bold tabular-nums dark:border-slate-800 ${
            fatura.diferenca === 0
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-amber-700 dark:text-amber-300'
          }`}
        >
          {formatarBRL(fatura.diferenca)}
        </dd>
      </dl>
      {fatura.diferencaExtracao !== 0 && (
        <Aviso tom="info">{T.somaDiferente(formatarBRL(Math.abs(fatura.diferencaExtracao)))}</Aviso>
      )}
      <fieldset data-chips-status className="flex flex-nowrap gap-2 overflow-x-auto pb-1">
        <legend className="sr-only">{T.filtros}</legend>
        {(
          [['TODOS', T.todos], ...chips.map((s) => [s, T.chip(ROTULO_STATUS_ITEM[s], contagem[s])])] as const
        ).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={filtro === valor}
            onClick={() => onFiltro(valor as FiltroStatus)}
            className={`min-h-11 shrink-0 rounded-full border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 ${
              filtro === valor
                ? 'border-marca-700 bg-marca-700 font-medium text-white dark:border-marca-400 dark:bg-marca-400 dark:text-slate-950'
                : 'border-slate-500 bg-white text-slate-900 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {rotulo}
          </button>
        ))}
      </fieldset>
    </>
  );
}
