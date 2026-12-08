import { textos } from '../../lib/textos';

export function PaginaMais() {
  return (
    <section>
      <h1 className="text-xl font-semibold">Mais</h1>
      <p>{textos.estado.emConstrucao}</p>
    </section>
  );
}
