import { formatarBRL } from '@extrato/shared';
import { textos } from '../../lib/textos';

const T = textos.mes;

/** Saldo do mês com receitas/despesas e, quando houver, gasto por dia e projeção (RF-MES). */
export function CartaoSaldo({
  saldo,
  receitas,
  despesas,
  gastoPorDia,
  projecao,
  fixosPendentes,
}: {
  saldo: number;
  receitas: number;
  despesas: number;
  gastoPorDia: number | null;
  projecao: number | null;
  fixosPendentes: number;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-md bg-slate-100 p-4 dark:bg-slate-800">
      <p className="text-sm">{T.saldo}</p>
      <p className="text-3xl font-semibold tabular-nums">{formatarBRL(saldo)}</p>
      <p className="text-sm tabular-nums">
        {T.receitasDespesas(formatarBRL(receitas), formatarBRL(despesas))}
      </p>
      {(gastoPorDia !== null || projecao !== null) && (
        <dl className="mt-1 grid grid-cols-2 gap-2 text-sm">
          {gastoPorDia !== null && (
            <div>
              <dt>{T.gastoPorDia}</dt>
              <dd className="font-semibold tabular-nums">{formatarBRL(gastoPorDia)}</dd>
            </div>
          )}
          {projecao !== null && (
            <div>
              <dt>{T.projecao}</dt>
              <dd className="font-semibold tabular-nums">{formatarBRL(projecao)}</dd>
            </div>
          )}
        </dl>
      )}
      {projecao !== null && fixosPendentes > 0 && <p className="text-sm">{T.projecaoSemFixos}</p>}
    </div>
  );
}
