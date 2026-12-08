import { Link } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { BOTAO_PRIMARIO, LINK } from '../../components/classes';
import { textos } from '../../lib/textos';

export function PaginaMes() {
  const { abrir } = useFolhaLancamento();
  return (
    <section className="flex flex-col items-start gap-3">
      <h1 className="text-xl font-semibold">{textos.paginas.mes}</h1>
      <p>{textos.estado.emConstrucao}</p>
      <Link to="/lancamentos" className={LINK}>
        {textos.mes.verLancamentos}
      </Link>
      <button type="button" className={BOTAO_PRIMARIO} onClick={abrir}>
        {textos.nav.novo}
      </button>
    </section>
  );
}
