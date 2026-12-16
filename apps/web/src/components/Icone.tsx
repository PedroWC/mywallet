import type { ReactNode } from 'react';

/** Família única de ícones (traço 2, 24x24). Decorativos: o significado sempre vem também em texto. */
const CAMINHOS = {
  mes: (
    <>
      <rect x="3" y="4.5" width="18" height="16" rx="2.5" />
      <path d="M3 9.5h18M8 3v3M16 3v3" />
    </>
  ),
  lista: <path d="M8 6.5h12M8 12h12M8 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01" />,
  fatura: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
      <path d="M2.5 10h19M6.5 15h4" />
    </>
  ),
  mais: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  novo: <path d="M12 5v14M5 12h14" strokeWidth="2.5" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  fechar: <path d="M6 6l12 12M18 6L6 18" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  alerta: (
    <>
      <path d="M12 3.5l9.5 16.5h-19L12 3.5z" />
      <path d="M12 10v4.5M12 17.5h.01" />
    </>
  ),
  cadeado: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V8a4 4 0 018 0v2.5" />
    </>
  ),
  relogio: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  chevron: <path d="M9 5.5l6.5 6.5L9 18.5" />,
  voltar: <path d="M15 5.5L8.5 12l6.5 6.5" />,
  'seta-cima': <path d="M12 19V5M6 11l6-6 6 6" />,
  'seta-baixo': <path d="M12 5v14M6 13l6 6 6-6" />,
  pendente: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5M12 16h.01" />
    </>
  ),
  repetir: (
    <path d="M17 3l3 3-3 3M4 11V9.5A3.5 3.5 0 017.5 6H20M7 21l-3-3 3-3M20 13v1.5a3.5 3.5 0 01-3.5 3.5H4" />
  ),
  parcelas: (
    <>
      <rect x="3" y="3.5" width="18" height="6" rx="1.5" />
      <rect x="3" y="14.5" width="18" height="6" rx="1.5" />
    </>
  ),
  pessoas: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18 14.8c1.9.7 3.2 2.4 3.5 5.2" />
    </>
  ),
  reserva: (
    <>
      <path d="M4 10.5c0-3 3.6-5.5 8-5.5s8 2.5 8 5.5-3.6 5.5-8 5.5c-1 0-2-.1-2.9-.4L5 18v-3.3C4.4 13.7 4 12.2 4 10.5z" />
      <path d="M16 9.5h.01" />
    </>
  ),
  anual: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  cadastros: (
    <>
      <path d="M3.5 7.5l8.5-4 8.5 4-8.5 4-8.5-4z" />
      <path d="M3.5 12l8.5 4 8.5-4M3.5 16.5l8.5 4 8.5-4" />
    </>
  ),
  config: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
    </>
  ),
  admin: <path d="M12 3l8 3v5.5c0 4.5-3.2 8.2-8 9.5-4.8-1.3-8-5-8-9.5V6l8-3zM9 12l2.2 2.2L15.5 10" />,
  vazio: (
    <>
      <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
      <path d="M8 9h8M8 13h8M8 17h4" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type NomeIcone = keyof typeof CAMINHOS;

export function Icone({ nome, className = 'size-5' }: { nome: NomeIcone; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      {CAMINHOS[nome]}
    </svg>
  );
}
