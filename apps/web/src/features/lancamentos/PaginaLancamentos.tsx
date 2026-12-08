import { textos } from '../../lib/textos';

export function PaginaLancamentos() {
  return (
    <section>
      <h1 className="text-xl font-semibold">Lançamentos</h1>
      <p>{textos.estado.emConstrucao}</p>
    </section>
  );
}
