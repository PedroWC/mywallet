import { Link } from 'react-router-dom';
import { LINK } from '../../components/classes';
import { textos } from '../../lib/textos';
import { PainelOperacional } from './PainelOperacional';

export function PaginaAdmin() {
  return (
    <section className="flex flex-col gap-4">
      <h1>{textos.admin.titulo}</h1>
      <PainelOperacional />
      <ul className="flex flex-col">
        <li>
          <Link to="/mais/admin/usuarios" className={LINK}>
            {textos.admin.usuarios}
          </Link>
        </li>
        <li>
          <Link to="/mais/admin/planos" className={LINK}>
            {textos.adminPlanos.titulo}
          </Link>
        </li>
        <li>
          <Link to="/mais/admin/convites" className={LINK}>
            {textos.admin.convites}
          </Link>
        </li>
        <li>
          <Link to="/mais/admin/auditoria" className={LINK}>
            {textos.admin.auditoria}
          </Link>
        </li>
      </ul>
    </section>
  );
}
