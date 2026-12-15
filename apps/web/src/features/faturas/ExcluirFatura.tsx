import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useExcluirFatura } from './api';

const T = textos.conferencia;

/**
 * S-12: "Excluir fatura" (só aberta) com confirmação inline. Sucesso volta para /faturas e anuncia;
 * o mesmo PDF pode então ser importado no cartão/mês certo.
 */
export function ExcluirFatura({ faturaId }: { faturaId: number }) {
  const excluir = useExcluirFatura(faturaId);
  const navigate = useNavigate();
  const { anunciar } = useAvisos();
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const confirmar = useRef<HTMLButtonElement>(null);
  const abriu = useRef(false);

  // Foco entre passos: abre → botão de confirmar; cancela → botão "Excluir fatura".
  useEffect(() => {
    if (confirmando) confirmar.current?.focus();
    else if (abriu.current) botao.current?.focus();
    abriu.current = confirmando;
  }, [confirmando]);

  async function enviar() {
    setErro(null);
    try {
      await excluir.mutateAsync();
      anunciar(T.excluida);
      navigate('/faturas');
    } catch (e) {
      setErro(mensagemDoErro(e));
    }
  }

  if (!confirmando) {
    return (
      <button
        ref={botao}
        type="button"
        className={`${BOTAO_SECUNDARIO} self-start`}
        onClick={() => setConfirmando(true)}
      >
        {T.excluir}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p>{T.confirmarExclusao}</p>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      <div className="flex gap-2">
        <button
          ref={confirmar}
          type="button"
          className={BOTAO_PRIMARIO}
          disabled={excluir.isPending}
          onClick={() => void enviar()}
        >
          {T.confirmarExcluir}
        </button>
        <button
          type="button"
          className={BOTAO_SECUNDARIO}
          disabled={excluir.isPending}
          onClick={() => {
            setErro(null);
            setConfirmando(false);
          }}
        >
          {T.cancelar}
        </button>
      </div>
    </div>
  );
}
