import type { ReactNode } from 'react';
import { Icone, type NomeIcone } from './Icone';

export type TomAviso = 'erro' | 'sucesso' | 'info';

const ESTILO: Record<TomAviso, { icone: NomeIcone; classe: string }> = {
  erro: {
    icone: 'alerta',
    classe: 'border-red-700 bg-red-50 text-red-900 dark:border-red-400 dark:bg-red-950 dark:text-red-100',
  },
  sucesso: {
    icone: 'check',
    classe:
      'border-emerald-700 bg-emerald-50 text-emerald-900 dark:border-emerald-400 dark:bg-emerald-950 dark:text-emerald-100',
  },
  info: {
    icone: 'info',
    classe: 'border-sky-700 bg-sky-50 text-sky-900 dark:border-sky-400 dark:bg-sky-950 dark:text-sky-100',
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
