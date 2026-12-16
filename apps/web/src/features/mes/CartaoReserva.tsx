import { formatarBRL } from '@extrato/shared';
import { Link } from 'react-router-dom';
import { CARTAO } from '../../components/classes';
import { textos } from '../../lib/textos';

const T = textos.reserva;

/** HU-24 #2: realizado × meta da reserva no mês; some sem meta e sem aportes. */
export function CartaoReserva({ aportes, meta }: { aportes: number; meta: number | null }) {
  if (meta === null && aportes === 0) return null;
  const realizado = formatarBRL(aportes);
  return (
    <Link to="/mais/reserva" className={`${CARTAO} flex min-h-11 flex-col gap-1 p-4`}>
      <span className="text-sm font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
        {T.doMes}
      </span>
      <span className="text-lg font-semibold tabular-nums">
        {meta === null ? realizado : T.realizadoDe(realizado, formatarBRL(meta))}
      </span>
      {/* Meta em valor é sempre > 0; meta 0 = percentual num mês sem receita. */}
      {meta === 0 && <span className="text-sm">{T.metaPercentualSemReceita}</span>}
    </Link>
  );
}
