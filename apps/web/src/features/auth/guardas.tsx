import type { Permissao } from '@extrato/shared';
import { type ReactNode, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AcessoNegado } from '../../components/AcessoNegado';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { textos } from '../../lib/textos';
import { usePermissoes } from '../admin/permissoes';
import { AceiteDosTermos, ROTA_MEUS_DADOS } from '../cadastro/AceiteDosTermos';
import { useControleSessao, useSessao } from './ProvedorSessao';

/** Bootstrap sem veredito do servidor (rede, 429, 5xx): não manda ao login; oferece nova tentativa. */
function ErroDeSessao() {
  const sessao = useControleSessao();
  const [tentando, setTentando] = useState(false);
  async function tentar() {
    setTentando(true);
    try {
      await sessao.renovar();
    } finally {
      setTentando(false);
    }
  }
  return (
    <main className="mx-auto max-w-sm p-4">
      <p role="alert">{textos.sessao.naoVerificada}</p>
      <button type="button" className={`${BOTAO_PRIMARIO} mt-4`} disabled={tentando} onClick={tentar}>
        {textos.sessao.tentarDeNovo}
      </button>
    </main>
  );
}

export function RotaProtegida({ children }: { children: ReactNode }) {
  const sessao = useSessao();
  const location = useLocation();
  if (sessao.status === 'carregando') return <p role="status">{textos.estado.carregando}</p>;
  if (sessao.status === 'erro') return <ErroDeSessao />;
  if (sessao.status === 'anonimo') {
    // Saída por exclusão de conta: o próximo login não volta à rota antiga.
    return <Navigate to="/entrar" state={sessao.motivo ? null : { de: location }} replace />;
  }
  // Quem não aceita os termos novos ainda pode exportar ou excluir os próprios dados.
  if (sessao.usuario.aceiteNecessario && location.pathname !== ROTA_MEUS_DADOS) return <AceiteDosTermos />;
  return <>{children}</>;
}

/** RN-PAP-01: sem papel administrativo volta ao Mês; com ele, mas sem a permissão da rota, vê "Acesso negado". */
export function RotaAdmin({ permissao, children }: { permissao?: Permissao; children: ReactNode }) {
  const sessao = useSessao();
  const { administra, pode } = usePermissoes();
  if (sessao.status === 'carregando') return <p role="status">{textos.estado.carregando}</p>;
  if (sessao.status === 'erro') return <ErroDeSessao />;
  if (!administra) return <Navigate to="/mes" replace />;
  if (permissao && !pode(permissao)) return <AcessoNegado titulo="h1" />;
  return <>{children}</>;
}

export function RotaPublica({ children }: { children: ReactNode }) {
  const sessao = useSessao();
  const location = useLocation();
  if (sessao.status === 'carregando') return <p role="status">{textos.estado.carregando}</p>;
  if (sessao.status === 'erro') return <ErroDeSessao />;
  if (sessao.status === 'autenticado') {
    const de = (location.state as { de?: { pathname?: string; search?: string; hash?: string } } | null)?.de;
    const p = de?.pathname;
    const interno = typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') && !p.includes('\\');
    const destino = interno ? `${p}${de?.search ?? ''}${de?.hash ?? ''}` : '/mes';
    return <Navigate to={destino} replace />;
  }
  return <>{children}</>;
}
