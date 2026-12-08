import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { textos } from '../../lib/textos';
import { useSessao } from './ProvedorSessao';

export function RotaProtegida({ children }: { children: ReactNode }) {
  const sessao = useSessao();
  const location = useLocation();
  if (sessao.status === 'carregando') return <p role="status">{textos.estado.carregando}</p>;
  if (sessao.status === 'anonimo') return <Navigate to="/entrar" state={{ de: location }} replace />;
  return <>{children}</>;
}

export function RotaAdmin({ children }: { children: ReactNode }) {
  const sessao = useSessao();
  if (sessao.status === 'carregando') return <p role="status">{textos.estado.carregando}</p>;
  if (sessao.status !== 'autenticado' || sessao.usuario.papel !== 'ADMIN') {
    return <Navigate to="/mes" replace />;
  }
  return <>{children}</>;
}

export function RotaPublica({ children }: { children: ReactNode }) {
  const sessao = useSessao();
  if (sessao.status === 'carregando') return <p role="status">{textos.estado.carregando}</p>;
  if (sessao.status === 'autenticado') return <Navigate to="/mes" replace />;
  return <>{children}</>;
}
