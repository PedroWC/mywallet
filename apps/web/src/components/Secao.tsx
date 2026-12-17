import type { ReactNode } from 'react';
import { Etiqueta } from './Etiqueta';

/** Seção rotulada pelo próprio `h2`; etiqueta e ação ficam na mesma linha do título. */
export function Secao({
  titulo,
  id,
  etiqueta,
  acao,
  children,
  className,
}: {
  titulo: string;
  id: string;
  etiqueta?: string;
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-xl font-bold">
          {titulo}
        </h2>
        {etiqueta && <Etiqueta>{etiqueta}</Etiqueta>}
        {acao}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}
