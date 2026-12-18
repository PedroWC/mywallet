import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const corTema = '#5B4BDB';
const corFundo = '#FBF8F3';

export default defineConfig({
  // Versão do build (SHA do commit no deploy) para ligar o relato de falha ao código que rodava.
  define: { __VERSAO_APP__: JSON.stringify(process.env.VITE_APP_VERSAO ?? 'dev') },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2}'],
        navigateFallbackDenylist: [/^\/api\//, /^\/health/, /^\/ready/],
      },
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
