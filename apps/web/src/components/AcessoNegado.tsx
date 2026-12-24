import { Link } from 'react-router-dom';
import { textos } from '../lib/textos';
import { LINK } from './classes';

/** RN-PAP-05: a página, ou a consulta, que o papel não alcança. Sempre com saída. */
export function AcessoNegado({ titulo: Titulo = 'p' }: { titulo?: 'h1' | 'p' }) {
  return (
    <section className="flex flex-col items-start gap-2">
      <Titulo className={Titulo === 'p' ? 'font-medium' : undefined}>{textos.acessoNegado.titulo}</Titulo>
      <p className="text-texto-2">{textos.acessoNegado.explicacao}</p>
      <Link to="/mais" className={LINK}>
        {textos.acessoNegado.voltar}
      </Link>
    </section>
  );
}
