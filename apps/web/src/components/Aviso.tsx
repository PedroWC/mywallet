import type { ReactNode } from 'react';
import { Icone, type NomeIcone } from './Icone';

export type TomAviso = 'erro' | 'sucesso' | 'info';

const ESTILO: Record<TomAviso, { icone: NomeIcone; classe: string }> = {
  erro: {
    icone: 'alerta',
    classe: 'border-perigo bg-superficie text-perigo',
  },
  sucesso: {
    icone: 'check',
    classe: 'border-ok-texto bg-superficie text-ok-texto',
  },
  info: {
    icone: 'info',
    classe: 'border-texto-2 bg-superficie text-texto-2',
  },
};

/** Ícone + texto: a cor nunca é o único indicador do tom. */
export function Aviso({ tom, children }: { tom: TomAviso; children: ReactNode }) {
  const { icone, classe } = ESTILO[tom];
  return (
    <div
      role={tom === 'erro' ? 'alert' : 'status'}
      className={`flex items-start gap-2 rounded-lg border-l-4 p-3 text-sm ${classe}`}
    >
      <Icone nome={icone} className="mt-0.5 size-4" />
      <div>{children}</div>
    </div>
  );
}
