import { formatarBRL } from '@extrato/shared';
import { Icone } from '../../components/Icone';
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
    <div className="flex flex-col gap-3 rounded-2xl bg-gradient-to-br from-marca-700 to-marca-900 p-5 text-white shadow-md">
      <p className="text-sm font-medium text-marca-100">{T.saldo}</p>
      <p className="text-4xl font-bold tabular-nums tracking-tight">{formatarBRL(saldo)}</p>
      {/* Texto único para leitores de tela; a versão visual abaixo é decorativa. */}
      <p className="sr-only">{T.receitasDespesas(formatarBRL(receitas), formatarBRL(despesas))}</p>
      <div aria-hidden="true" className="grid grid-cols-2 gap-3 border-t border-white/20 pt-3 text-sm">
        <div className="flex flex-col gap-0.5">
          <span className="flex items-center gap-1 text-marca-100">
            <Icone nome="seta-cima" className="size-4" /> Receitas
          </span>
          <span className="text-base font-semibold tabular-nums">{formatarBRL(receitas)}</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="flex items-center gap-1 text-marca-100">
            <Icone nome="seta-baixo" className="size-4" /> Despesas
          </span>
          <span className="text-base font-semibold tabular-nums">{formatarBRL(despesas)}</span>
        </div>
      </div>
      {(gastoPorDia !== null || projecao !== null) && (
        <dl className="grid grid-cols-2 gap-3 border-t border-white/20 pt-3 text-sm">
          {gastoPorDia !== null && (
            <div>
              <dt className="text-marca-100">{T.gastoPorDia}</dt>
              <dd className="font-semibold tabular-nums">{formatarBRL(gastoPorDia)}</dd>
            </div>
          )}
          {projecao !== null && (
            <div>
              <dt className="text-marca-100">{T.projecao}</dt>
              <dd className="font-semibold tabular-nums">{formatarBRL(projecao)}</dd>
            </div>
          )}
        </dl>
      )}
      {projecao !== null && fixosPendentes > 0 && (
        <p className="text-sm text-marca-100">{T.projecaoSemFixos}</p>
      )}
    </div>
  );
}
