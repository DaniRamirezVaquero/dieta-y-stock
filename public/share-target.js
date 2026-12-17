// Lo importa el service worker de Workbox (vite.config.ts → workbox.importScripts).
// Recibe el PDF que se comparte desde otra app (Web Share Target), lo deja en Cache Storage y abre la revisión.
// Las constantes SHARE_CACHE y SHARED_KEY se repiten en src/lib/receipt/sharedTicket.ts: tienen que coincidir.
const SHARE_PATH = '/stock/ticket/compartido'
const SHARE_CACHE = 'ticket-compartido'
const SHARED_KEY = '/ticket-compartido.pdf'

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || url.pathname !== SHARE_PATH) return
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData()
        const file = form.get('ticket')
        if (file && typeof file !== 'string') {
          const cache = await caches.open(SHARE_CACHE)
          await cache.put(
            SHARED_KEY,
            new Response(file, {
              headers: {
                'content-type': file.type || 'application/pdf',
                'x-file-name': encodeURIComponent(file.name || 'ticket.pdf'),
              },
            }),
          )
          return Response.redirect(`${url.origin}/stock/ticket?compartido=1`, 303)
        }
      } catch {
        // Cae a la redirección de error.
      }
      return Response.redirect(`${url.origin}/stock/ticket?compartido=error`, 303)
    })(),
  )
})
