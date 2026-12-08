import { useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { BOTAO_SECUNDARIO } from '../cadastros/ListaCadastro';
import { useExcluirLancamento } from './api';

const T = textos.lista;

/** Confirmação inline de exclusão (HU-11 #4); lançamento conferido pede segunda confirmação (RN-LAN). */
export function ConfirmarExclusao({
  id,
  onExcluido,
  onCancelar,
}: {
  id: number;
  onExcluido(): void;
  onCancelar(): void;
}) {
  const excluir = useExcluirLancamento();
  const [aviso, setAviso] = useState<{ texto: string; conferido: boolean } | null>(null);

  async function enviar(confirmarConferido: boolean) {
    setAviso(null);
    try {
      await excluir.mutateAsync({ id, confirmarConferido });
      onExcluido();
    } catch (e) {
      if (e instanceof ErroApi && e.code === 'CONFIRMACAO_CONFERIDO_NECESSARIA') {
        setAviso({ texto: e.detail, conferido: true });
      } else {
        setAviso({ texto: mensagemDoErro(e), conferido: false });
      }
    }
  }

  return (
    <div className="flex flex-col gap-2 py-2">
      <p>{T.confirmarExclusao}</p>
      {aviso && <Aviso tom={aviso.conferido ? 'info' : 'erro'}>{aviso.texto}</Aviso>}
      <div className="flex gap-2">
        <button
          type="button"
          className={BOTAO_PRIMARIO}
          disabled={excluir.isPending}
          onClick={() => void enviar(aviso?.conferido ?? false)}
        >
          {aviso?.conferido ? T.confirmarConferido : T.confirmar}
        </button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={onCancelar}>
          {T.cancelar}
        </button>
      </div>
    </div>
  );
}
