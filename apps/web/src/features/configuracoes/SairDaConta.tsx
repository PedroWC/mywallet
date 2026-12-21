import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { BOTAO_PERIGO, BOTAO_SECUNDARIO } from '../../components/classes';
import { Icone } from '../../components/Icone';
import { textos } from '../../lib/textos';
import { useControleSessao } from '../auth/ProvedorSessao';
import { useFilaOffline } from '../lancamentos/ProvedorFilaOffline';

/** Sair da conta. Com lançamentos pendentes na fila offline, pede confirmação antes de apagar (HU-30). */
export function SairDaConta() {
  const sessao = useControleSessao();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fila = useFilaOffline();
  const [confirmando, setConfirmando] = useState(false);

  /** Logout manual: apaga fila e cadastros locais deste usuário (HU-30); sessão expirada não passa por aqui. */
  async function sair() {
    try {
      await fila.apagarTudo();
    } catch {
      // Sem acesso ao armazenamento não há o que apagar; o logout segue.
    }
    try {
      await sessao.sair();
    } finally {
      // Local e incondicional: o logout no servidor é de melhor esforço.
      sessao.limpar();
      queryClient.clear();
      navigate('/entrar', { replace: true });
    }
  }

  if (confirmando) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Aviso tom="erro">{textos.fila.sairComPendentes(fila.itens.length)}</Aviso>
        <div className="flex gap-2">
          <button type="button" className={BOTAO_PERIGO} onClick={() => void sair()}>
            {textos.fila.sairEPerder}
          </button>
          <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setConfirmando(false)}>
            {textos.fila.cancelar}
          </button>
        </div>
      </div>
    );
  }
  return (
    <button
      type="button"
      className={`${BOTAO_PERIGO} w-full gap-2`}
      onClick={() => (fila.itens.length > 0 ? setConfirmando(true) : void sair())}
    >
      <Icone nome="sair" className="size-5" />
      {textos.auth.sair}
    </button>
  );
}
