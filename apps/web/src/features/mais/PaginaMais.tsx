import { Link } from 'react-router-dom';
import { useSessao } from '../auth/ProvedorSessao';

export function PaginaMais() {
  const sessao = useSessao();
  const admin = sessao.status === 'autenticado' && sessao.usuario.papel === 'ADMIN';
  return (
    <section>
      <h1 className="text-xl font-semibold">Mais</h1>
      <ul className="mt-4 space-y-2">
        <li>
          <Link to="/mais/configuracoes">Configurações</Link>
        </li>
        {admin && (
          <li>
            <Link to="/mais/admin">Admin</Link>
          </li>
        )}
      </ul>
    </section>
  );
}
