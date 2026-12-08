import { Link } from 'react-router-dom';
import { LINK } from '../../components/classes';
import { textos } from '../../lib/textos';

export function PaginaAdmin() {
  return (
    <section>
      <h1 className="text-xl font-semibold">{textos.admin.titulo}</h1>
      <ul className="mt-4 flex flex-col">
        <li>
          <Link to="/mais/admin/usuarios" className={LINK}>
            {textos.admin.usuarios}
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
