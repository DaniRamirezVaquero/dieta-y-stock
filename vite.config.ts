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
        // El paquete principal pasa de los 2 MiB que Workbox precachea por defecto y el build falla.
        // Partirlo por rutas está apuntado como issue.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      manifest: {
        name: 'Táper',
        short_name: 'Táper',
        description: 'Plan de comidas y despensa compartida de casa',
        lang: 'es',
        theme_color: '#2F6B4F',
        background_color: '#F3F5EF',
        // Un solo icono de manifiesto, el oscuro (ningún navegador elige variante por tema); la clara está preparada en public/.
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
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
