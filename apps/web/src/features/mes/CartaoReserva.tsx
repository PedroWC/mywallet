import { Link } from 'react-router-dom';
import { Valor } from '../../components/Valor';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';

const T = textos.reserva;

/** HU-24 #2: realizado × meta da reserva no mês; some sem meta e sem aportes. */
export function CartaoReserva({ aportes, meta }: { aportes: number; meta: number | null }) {
  const formatarBRL = useFormatarBRL();
  if (meta === null && aportes === 0) return null;
  const atingida = meta !== null && meta > 0 && aportes >= meta;
  return (
    <Link to="/mais/reserva" className="flex min-h-11 flex-col gap-1 rounded-2xl bg-superficie p-4">
      <span className="text-sm text-texto-2">{T.doMes}</span>
      {meta === null ? (
        <Valor centavos={aportes} className="text-lg font-bold" />
      ) : (
        <span className="text-lg font-bold">{T.realizadoDe(formatarBRL(aportes), formatarBRL(meta))}</span>
      )}
      {atingida && (
        <span className="text-sm font-medium text-ok-texto">
          <span aria-hidden="true">✓ </span>
          {textos.mes.metaAtingida}
        </span>
      )}
      {/* Meta em valor é sempre > 0; meta 0 = percentual num mês sem receita. */}
      {meta === 0 && <span className="text-sm text-texto-2">{T.metaPercentualSemReceita}</span>}
    </Link>
  );
}
