import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAvisos } from '../../components/Avisos';
import { ConfirmarAcao } from '../../components/ConfirmarAcao';
import { BOTAO_SECUNDARIO } from '../../components/classes';
import { textos } from '../../lib/textos';
import { useExcluirFatura } from './api';

const T = textos.conferencia;

/**
 * S-12: "Excluir fatura" (só aberta) com `ConfirmarAcao` (C-03). Sucesso volta para /faturas e anuncia;
 * o mesmo PDF pode então ser importado no cartão/mês certo.
 */
export function ExcluirFatura({ faturaId }: { faturaId: number }) {
  const excluir = useExcluirFatura(faturaId);
  const navigate = useNavigate();
  const { anunciar } = useAvisos();
  const [confirmando, setConfirmando] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const abriu = useRef(false);

  // Ao cancelar, o foco volta para o botão "Excluir fatura" (o ConfirmarAcao já foca o cancelar ao abrir).
  useEffect(() => {
    if (!confirmando && abriu.current) botao.current?.focus();
    abriu.current = confirmando;
  }, [confirmando]);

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
    <ConfirmarAcao
      texto={T.confirmarExclusao}
      rotuloConfirmar={T.confirmarExcluir}
      rotuloCancelar={T.cancelar}
      onCancelar={() => setConfirmando(false)}
      onConfirmar={async () => {
        await excluir.mutateAsync();
        anunciar(T.excluida);
        navigate('/faturas');
        return undefined;
      }}
    />
  );
}
