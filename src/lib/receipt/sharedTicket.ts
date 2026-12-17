// Mismas cadenas que public/share-target.js (el service worker las escribe, aquí se leen).
const SHARE_CACHE = 'ticket-compartido'
const SHARED_KEY = '/ticket-compartido.pdf'
const DEFAULT_NAME = 'ticket.pdf'

// El PDF que llegó por «Compartir»: se lee y se borra de la caché. null si no hay nada o el navegador no tiene caché.
export async function takeSharedTicket(): Promise<File | null> {
  try {
    if (typeof caches === 'undefined') return null
    const cache = await caches.open(SHARE_CACHE)
    const response = await cache.match(SHARED_KEY)
    if (!response) return null
    const blob = await response.blob()
    const name = decodeURIComponent(response.headers.get('x-file-name') ?? DEFAULT_NAME)
    await cache.delete(SHARED_KEY)
    return new File([blob], name, { type: blob.type || 'application/pdf' })
  } catch {
    return null
  }
}
