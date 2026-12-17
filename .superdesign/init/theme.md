# Theme — Extrato

## Parte 1 — Resumo de tokens

- **CSS:** Tailwind CSS v4 via `@tailwindcss/vite`; tokens em `@theme` dentro de `apps/web/src/styles.css`. Sem tailwind.config.
- **Tema:** claro e escuro automáticos (`prefers-color-scheme`, variantes `dark:`).
- **Marca (teal):** marca-50 #f0fdfa · 100 #ccfbf1 · 200 #99f6e4 · 300 #5eead4 · 400 #2dd4bf · 500 #14b8a6 · 600 #0d9488 · **700 #0f766e (primária clara)** · 800 #115e59 · 900 #134e4a. No escuro a primária é marca-400.
- **Neutros:** escala `slate` do Tailwind. Fundo claro slate-50 (#f8fafc), superfícies white; escuro slate-950 / slate-900. Texto slate-900 / slate-100; secundário slate-600/700.
- **Semânticas:** receita/conferido = emerald; despesa/erro = red/rose (red-700); atenção = amber (amber-600, amber-50 fundo); informação = sky.
- **Tipografia:** `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. h1 text-2xl bold tracking-tight; título de seção text-sm semibold uppercase tracking-wide slate-600; valores `tabular-nums`; saldo principal text-4xl bold.
- **Raios:** rounded-lg (botões, inputs), rounded-xl (cartões), rounded-2xl (cartão de saldo), rounded-full (botões de mês, FAB, barras).
- **Sombras:** shadow-sm + ring-1 ring-slate-200 em todo cartão (CARTAO); shadow-md no cartão de saldo; shadow-lg no FAB e toast.
- **Espaçamento:** página p-4, gap-4 entre blocos, cartões p-4; alvos de toque min-h-11 (44px).
- **Foco:** outline 2px #0f766e (escuro #5eead4), offset 2px.
- **Viewport-alvo:** 390x844 (celular). Coluna max-w-3xl.
- **PWA:** theme_color #0f766e, background_color #f8fafc.

## Parte 2 — Fontes brutas

### `apps/web/src/styles.css`

```css
@import "tailwindcss";

/* Marca única (teal). Receita/conferido = emerald, despesa/erro = rose/red,
   atenção = amber, informação = sky: definidos onde são usados. */
@theme {
  --color-marca-50: #f0fdfa;
  --color-marca-100: #ccfbf1;
  --color-marca-200: #99f6e4;
  --color-marca-300: #5eead4;
  --color-marca-400: #2dd4bf;
  --color-marca-500: #14b8a6;
  --color-marca-600: #0d9488;
  --color-marca-700: #0f766e;
  --color-marca-800: #115e59;
  --color-marca-900: #134e4a;
}

:root {
  color-scheme: light dark;
}

html {
  /* Evita que o foco por teclado fique escondido sob a barra inferior fixa (WCAG 2.4.11). */
  scroll-padding-bottom: 6rem;
}

body {
  @apply bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100;
  margin: 0;
  min-height: 100dvh;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}

h1 {
  @apply text-2xl font-bold tracking-tight;
}

/* Foco: 3:1 mínimo contra o fundo nos dois temas (WCAG 1.4.11). */
:focus-visible {
  outline: 2px solid #0f766e;
  outline-offset: 2px;
}

@media (prefers-color-scheme: dark) {
  :focus-visible {
    outline-color: #5eead4;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

### `apps/web/vite.config.ts` (manifest PWA)

```ts
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const corTema = '#0f766e';
const corFundo = '#f8fafc';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: { navigateFallbackDenylist: [/^\/api\//, /^\/health/, /^\/ready/] },
      manifest: {
        name: 'Extrato',
        short_name: 'Extrato',
        lang: 'pt-BR',
        theme_color: corTema,
        background_color: corFundo,
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
  server: {
    proxy: {
      // Sem nginx em dev, a API precisa de um IP de cliente para o limite de login.
      // VITE_API_ALVO: o e2e (scripts/e2e.ts) aponta o proxy para a API dele.
      '/api': {
        target: process.env.VITE_API_ALVO ?? 'http://localhost:3000',
        headers: { 'X-Real-IP': '127.0.0.1' },
      },
    },
  },
});
```
