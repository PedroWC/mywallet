import type { ReactNode } from 'react';
import { SUPERFICIE } from '../../components/classes';

/** Um número em destaque. Vai dentro de um `<dl>`. */
export function Indicador({
  rotulo,
  valor,
  detalhe,
  className = '',
}: {
  rotulo: string;
  valor: ReactNode;
  detalhe?: string;
  className?: string;
}) {
  return (
    <div className={`${SUPERFICIE} flex flex-col gap-1 p-3 ${className}`.trim()}>
      <dt className="text-sm text-texto-2">{rotulo}</dt>
      <dd className="font-mono text-2xl font-semibold tabular-nums">{valor}</dd>
      {detalhe && <dd className="text-xs text-texto-2">{detalhe}</dd>}
    </div>
  );
}
