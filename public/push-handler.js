// Lo importa el service worker de Workbox (vite.config.ts → workbox.importScripts).
// Muestra los avisos push (PushPayload de la Edge Function send-notifications: title, lines, url, tag, icon,
// badge, actions) y, al tocarlos, abre la ruta del aviso en la app.
const DEFAULT_TITLE = 'Táper'
const ICON = '/pwa-192x192.png'
// Badge de reserva: silueta monocroma (Android solo usa el canal alfa; el icono en color saldría mancha sólida).
const BADGE = '/monochrome-icon-512x512.png'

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

// Hasta 2 acciones de Chrome en Android: «dismiss» solo retira el aviso y el resto abre su ruta. Texto plano y corto.
function safeActions(actions) {
  if (!Array.isArray(actions)) return []
  return actions
    .filter((a) => a && typeof a.action === 'string' && typeof a.title === 'string' && a.title)
    .slice(0, 2)
    .map((a) => ({ action: a.action.slice(0, 20), title: a.title.slice(0, 30) }))
}

// Un botón puede abrir otra ruta que la del aviso («Ya lo saqué»).
function actionUrls(actions) {
  if (!Array.isArray(actions)) return {}
  return Object.fromEntries(
    actions.filter((a) => a && typeof a.url === 'string').map((a) => [String(a.action).slice(0, 20), safePath(a.url)]),
  )
}

// El cuerpo es una línea por dato; `body` es el respaldo de un payload sin líneas.
function bodyFrom(data) {
  if (!Array.isArray(data.lines)) return data.body
  const lines = data.lines.filter((line) => typeof line === 'string')
  return lines.length > 0 ? lines.join('\n') : data.body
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
      body: bodyFrom(data),
      tag: data.tag,
      // Un aviso que sustituye a otro con el mismo tag (el segundo del batido) también tiene que sonar.
      // El fijado puesto al día (issue 360) es la excepción: cambia en silencio.
      renotify: Boolean(data.tag) && data.silent !== true,
      silent: data.silent === true,
      data: { url: safePath(data.url), actionUrls: actionUrls(data.actions) },
      icon: data.icon ? safePath(data.icon) : ICON,
      badge: data.badge ? safePath(data.badge) : BADGE,
      requireInteraction: data.requireInteraction === true,
      lang: 'es',
      actions: safeActions(data.actions),
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  if (event.action === 'dismiss') return
  const data = event.notification.data || {}
  const path = (event.action && data.actionUrls && data.actionUrls[event.action]) || data.url
  const target = new URL(safePath(path), self.location.origin).href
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
