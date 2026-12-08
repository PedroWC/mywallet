import { textos } from '../../lib/textos';

export function PaginaFaturas() {
  return (
    <section>
      <h1 className="text-xl font-semibold">Faturas</h1>
      <p>{textos.estado.emConstrucao}</p>
    </section>
  );
}
