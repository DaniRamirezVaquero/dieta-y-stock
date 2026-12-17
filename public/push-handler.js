// Lo importa el service worker de Workbox (vite.config.ts → workbox.importScripts).
// Muestra los avisos push (payload {title, body, url, tag} de la Edge Function send-notifications) y, al tocarlos,
// abre la ruta del aviso en la app.
const DEFAULT_TITLE = 'Dieta y Stock'
const ICON = '/pwa-192x192.png'
const BADGE = '/pwa-64x64.png'

// Solo rutas de la propia app: se resuelve contra el origen y se acepta si sigue siendo el mismo
// («//x», «/\x», «https://otro» y «javascript:» acaban en otro origen o esquema).
function safePath(url) {
  if (typeof url !== 'string') return '/'
  try {
    const parsed = new URL(url, self.location.origin)
    if (parsed.origin !== self.location.origin) return '/'
    return parsed.pathname + parsed.search + parsed.hash
  } catch {
    return '/'
  }
}

// Hasta 2 acciones de Chrome en Android; todas abren la ruta del aviso. Solo texto plano y corto.
function safeActions(actions) {
  if (!Array.isArray(actions)) return []
  return actions
    .filter((a) => a && typeof a.action === 'string' && typeof a.title === 'string' && a.title)
    .slice(0, 2)
    .map((a) => ({ action: a.action.slice(0, 20), title: a.title.slice(0, 30) }))
}

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  event.waitUntil(
    self.registration.showNotification(data.title || DEFAULT_TITLE, {
      body: data.body,
      tag: data.tag,
      // Un aviso que sustituye a otro con el mismo tag (el segundo del batido) también tiene que sonar.
      renotify: Boolean(data.tag),
      data: { url: safePath(data.url) },
      icon: ICON,
      badge: BADGE,
      lang: 'es',
      actions: safeActions(data.actions),
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(safePath(event.notification.data && event.notification.data.url), self.location.origin).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin)
      if (open) {
        await open.focus()
        if ('navigate' in open) await open.navigate(target)
        return
      }
      await self.clients.openWindow(target)
    })(),
  )
})
