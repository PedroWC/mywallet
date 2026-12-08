import { textos } from '../../lib/textos';

export function PaginaMes() {
  return (
    <section>
      <h1 className="text-xl font-semibold">Mês</h1>
      <p>{textos.estado.emConstrucao}</p>
    </section>
  );
}
