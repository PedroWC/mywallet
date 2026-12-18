import { Icone } from '../../components/Icone';
import { textos } from '../../lib/textos';
import { useFilaOffline } from './ProvedorFilaOffline';

const T = textos.fila;

/** RF-LAN-13: o que está guardado no aparelho. Texto e ícone, nunca só cor; some com a fila vazia. */
export function FaixaPendentes() {
  const { pendentes, precisamAtencao, antigos } = useFilaOffline();
  if (pendentes + precisamAtencao === 0) return null;
  return (
    <div
      role="status"
      className="mb-3 flex items-start gap-2 rounded-lg border-l-4 border-texto-2 bg-superficie p-3 text-sm text-texto"
    >
      <Icone nome="info" className="mt-0.5 size-4" />
      <div className="flex flex-col gap-1">
        {pendentes > 0 && <p>{T.aguardando(pendentes)}</p>}
        {precisamAtencao > 0 && <p className="font-semibold">{T.atencao(precisamAtencao)}</p>}
        {antigos > 0 && <p>{T.antigos(antigos)}</p>}
      </div>
    </div>
  );
}
