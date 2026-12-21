import type { ConferenciaDto, StatusItemFatura } from '@extrato/shared';
import { Aviso } from '../../components/Aviso';
import { SUPERFICIE } from '../../components/classes';
import { Valor } from '../../components/Valor';
import { useFormatarBRL } from '../../lib/modo-discreto';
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
  const formatarBRL = useFormatarBRL();
  const { fatura, contagem } = conferencia;
  const chips = ORDEM_STATUS_ITEM.filter((s) => contagem[s] > 0);
  return (
    <>
      <dl className={`${SUPERFICIE} grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 p-4`}>
        <dt>{T.totalFatura}</dt>
        <dd className="text-right font-medium tabular-nums">
          <Valor centavos={fatura.totalFatura} />
        </dd>
        <dt>{T.totalLancado}</dt>
        <dd className="text-right font-medium tabular-nums">
          <Valor centavos={fatura.totalLancado} />
        </dd>
        <dt className="border-t border-linha pt-1 font-semibold">{T.diferenca}</dt>
        <dd
          className={`border-t border-linha pt-1 text-right text-lg font-bold tabular-nums ${
            fatura.diferenca === 0 ? 'text-ok-texto' : 'text-alerta-texto'
          }`}
        >
          <Valor centavos={fatura.diferenca} />
        </dd>
      </dl>
      {fatura.diferencaExtracao !== 0 && (
        <Aviso tom="info">{T.somaDiferente(formatarBRL(Math.abs(fatura.diferencaExtracao)))}</Aviso>
      )}
      <fieldset data-chips-status className="relative flex min-w-0 flex-nowrap gap-2 overflow-x-auto pb-1">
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
                ? 'border-marca bg-marca font-medium text-sobre-marca'
                : 'border-campo bg-superficie text-texto hover:bg-fundo'
            }`}
          >
            {rotulo}
          </button>
        ))}
      </fieldset>
    </>
  );
}
