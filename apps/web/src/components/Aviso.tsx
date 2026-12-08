import type { ReactNode } from 'react';

export type TomAviso = 'erro' | 'sucesso' | 'info';

const ESTILO: Record<TomAviso, { icone: string; classe: string }> = {
  erro: { icone: '✕', classe: 'border-red-700 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100' },
  sucesso: {
    icone: '✓',
    classe: 'border-green-700 bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100',
  },
  info: {
    icone: 'ℹ',
    classe: 'border-blue-700 bg-blue-50 text-blue-900 dark:bg-blue-950 dark:text-blue-100',
  },
};

/** Ícone + texto: a cor nunca é o único indicador do tom. */
export function Aviso({ tom, children }: { tom: TomAviso; children: ReactNode }) {
  const { icone, classe } = ESTILO[tom];
  return (
    <div
      role={tom === 'erro' ? 'alert' : 'status'}
      className={`flex gap-2 rounded-md border p-3 text-sm ${classe}`}
    >
      <span aria-hidden="true">{icone}</span>
      <div>{children}</div>
    </div>
  );
}
