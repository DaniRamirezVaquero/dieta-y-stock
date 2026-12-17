import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // pdf.js y mammoth (importación de dietas) se cargan bajo demanda: no se precachean (la app no tiene modo offline).
      // share-target.js (public/) atiende el POST del Web Share Target dentro del service worker generado;
      // push-handler.js muestra los avisos push y abre la app al tocarlos.
      workbox: {
        globIgnores: ['**/pdf.worker*', '**/pdf-*.js', '**/lib-*.js'],
        importScripts: ['share-target.js', 'push-handler.js'],
      },
      pwaAssets: { config: true },
      manifest: {
        name: 'Gestión Dieta y Stock',
        short_name: 'Dieta y Stock',
        description: 'Plan de comidas y despensa compartida de casa',
        lang: 'es',
        theme_color: '#2F6B4F',
        background_color: '#F3F5EF',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        // Compartir el PDF del ticket desde Gmail abre /stock/ticket (solo con la PWA instalada, en Android).
        share_target: {
          action: '/stock/ticket/compartido',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'ticket', accept: ['application/pdf', '.pdf'] }] },
        },
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
