import { Link } from 'react-router-dom';
import { textos } from '../../lib/textos';
import { useSessao } from '../auth/ProvedorSessao';

export function PaginaMais() {
  const sessao = useSessao();
  const admin = sessao.status === 'autenticado' && sessao.usuario.papel === 'ADMIN';
  return (
    <section>
      <h1 className="text-xl font-semibold">{textos.paginas.mais}</h1>
      <ul className="mt-4 space-y-2">
        <li>
          <Link to="/mais/cadastros">{textos.cadastros.titulo}</Link>
        </li>
        <li>
          <Link to="/mais/fixos">{textos.fixos.titulo}</Link>
        </li>
        <li>
          <Link to="/mais/parcelas">{textos.parcelas.titulo}</Link>
        </li>
        <li>
          <Link to="/mais/a-receber">{textos.aReceber.titulo}</Link>
        </li>
        <li>
          <Link to="/mais/reserva">{textos.reserva.titulo}</Link>
        </li>
        <li>
          <Link to="/mais/anual">{textos.anual.titulo}</Link>
        </li>
        <li>
          <Link to="/lancamentos/pendentes">{textos.pendentes.titulo}</Link>
        </li>
        <li>
          <Link to="/mais/configuracoes">{textos.paginas.configuracoes}</Link>
        </li>
        {admin && (
          <li>
            <Link to="/mais/admin">{textos.paginas.admin}</Link>
          </li>
        )}
      </ul>
    </section>
  );
}
