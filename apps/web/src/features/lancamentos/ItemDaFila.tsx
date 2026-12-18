import { useState } from 'react';
import { useFolhaLancamento } from '../../app/provedores';
import { BOTAO_PERIGO, BOTAO_SECUNDARIO } from '../../components/classes';
import { Valor } from '../../components/Valor';
import type { ItemFila } from '../../lib/fila-offline/tipos';
import { textos } from '../../lib/textos';
import { useFilaOffline } from './ProvedorFilaOffline';

const T = textos.fila;
const ddmm = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

/** Linha da fila offline na lista de lançamentos (S-06): selo, motivo e ações (HU-29). */
export function ItemDaFila({ item }: { item: ItemFila }) {
  const { reenviar, descartar } = useFilaOffline();
  const { abrir } = useFolhaLancamento();
  const [confirmando, setConfirmando] = useState(false);
  const atencao = item.estado === 'ATENCAO';
  const duplicidade = atencao && item.duplicidade === true;
  const nome = item.corpo.estabelecimento;

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{nome}</p>
          <p className="text-sm text-texto-2">{ddmm(item.corpo.data)}</p>
        </div>
        <Valor centavos={item.corpo.valor} />
      </div>
      <p className={`text-sm font-semibold ${atencao ? 'text-perigo' : 'text-texto-2'}`}>
        {atencao ? T.seloAtencao : T.seloAguardando}
      </p>
      {atencao && item.motivo && <p className="text-sm">{item.motivo}</p>}
      {item.estado !== 'ENVIANDO' &&
        (confirmando ? (
          <div className="flex flex-col gap-2">
            <p>{T.confirmarDescarte}</p>
            <div className="flex gap-2">
              <button type="button" className={BOTAO_PERIGO} onClick={() => void descartar(item.id)}>
                {T.confirmarDescartar}
              </button>
              <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setConfirmando(false)}>
                {T.cancelar}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2" role="group" aria-label={T.acoesDe(nome)}>
            {duplicidade ? (
              <button
                type="button"
                className={`${BOTAO_SECUNDARIO} min-h-11`}
                onClick={() => void reenviar(item.id, { confirmarDuplicidade: true })}
              >
                {T.salvarMesmoAssim}
              </button>
            ) : (
              <button
                type="button"
                className={`${BOTAO_SECUNDARIO} min-h-11`}
                onClick={() => abrir({ itemDaFila: item })}
              >
                {T.editar}
              </button>
            )}
            <button
              type="button"
              className={`${BOTAO_SECUNDARIO} min-h-11`}
              onClick={() => setConfirmando(true)}
            >
              {T.descartar}
            </button>
          </div>
        ))}
    </li>
  );
}
