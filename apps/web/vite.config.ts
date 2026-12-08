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
      '/api': { target: 'http://localhost:3000', headers: { 'X-Real-IP': '127.0.0.1' } },
    },
  },
});
