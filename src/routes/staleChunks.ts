// Tras un despliegue, una pestaña abierta puede pedir trozos de código que ya no existen: recargar trae los
// nuevos. Solo una vez por minuto, para no entrar en bucle cuando lo que falla es la red.
const KEY = 'taper:recarga-por-codigo'
const MIN_GAP_MS = 60_000

export function reloadOnStaleChunk(reload: () => void = () => window.location.reload()) {
  const onError = () => {
    try {
      const last = Number(window.sessionStorage.getItem(KEY) ?? 0)
      if (Date.now() - last < MIN_GAP_MS) return
      window.sessionStorage.setItem(KEY, String(Date.now()))
    } catch {
      return
    }
    reload()
  }
  window.addEventListener('vite:preloadError', onError)
  return () => window.removeEventListener('vite:preloadError', onError)
}
