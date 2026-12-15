import { formatarBRL } from '@extrato/shared';
import { Link } from 'react-router-dom';
import { textos } from '../../lib/textos';

const T = textos.reserva;

/** HU-24 #2: realizado × meta da reserva no mês; some sem meta e sem aportes. */
export function CartaoReserva({ aportes, meta }: { aportes: number; meta: number | null }) {
  if (meta === null && aportes === 0) return null;
  const realizado = formatarBRL(aportes);
  return (
    <Link
      to="/mais/reserva"
      className="flex min-h-11 flex-col gap-1 rounded-md border border-slate-300 p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:border-slate-700"
    >
      <span className="text-sm font-medium">{T.doMes}</span>
      <span className="tabular-nums">
        {meta === null ? realizado : T.realizadoDe(realizado, formatarBRL(meta))}
      </span>
      {/* Meta em valor é sempre > 0; meta 0 = percentual num mês sem receita. */}
      {meta === 0 && <span className="text-sm">{T.metaPercentualSemReceita}</span>}
    </Link>
  );
}
