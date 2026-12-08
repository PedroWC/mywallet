import { textos } from '../../lib/textos';

export function PaginaMes() {
  return (
    <section>
      <h1 className="text-xl font-semibold">{textos.paginas.mes}</h1>
      <p>{textos.estado.emConstrucao}</p>
    </section>
  );
}
