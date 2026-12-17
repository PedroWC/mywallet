import type { ReactNode } from 'react';

/** Texto auxiliar curto ao lado de um título. */
export function Etiqueta({ children }: { children: ReactNode }) {
  return <p className="text-sm text-texto-2">{children}</p>;
}
