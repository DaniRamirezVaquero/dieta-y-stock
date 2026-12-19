// Pantalla de carga de index.html (#splash): se queda en bucle hasta que la app está lista y entonces hace su
// salida y se retira del DOM. Idempotente: llamarla de nuevo, o sin pantalla de carga, no hace nada.
const EXIT_FALLBACK_MS = 2500

export function dismissSplash(): void {
  const splash = document.getElementById('splash')
  if (!splash || splash.classList.contains('s-exit')) return
  splash.classList.add('s-exit')
  const remove = () => splash.remove()
  // La animación de salida acaba en el propio contenedor (los hijos también emiten animationend).
  splash.addEventListener('animationend', (event) => {
    if (event.target === splash) remove()
  })
  // Sin animación (pestaña en segundo plano, movimiento reducido en algunos motores) no habría animationend.
  window.setTimeout(remove, EXIT_FALLBACK_MS)
}

// La pantalla de carga no se retira en cuanto la sesión se resuelve: debajo la pantalla aún está cargando sus datos
// y se vería vacía. Se espera a que no quede nada cargando (`data-loading` / `aria-busy`) y, además, a que la
// apertura y un poco de bucle hayan podido verse (MIN_SPLASH_MS desde que empezó la página).
export const MIN_SPLASH_MS = 2400
const SETTLE_MS = 150
const MAX_WAIT_MS = 4000
const BUSY = '[data-loading], [aria-busy="true"]'

// Devuelve la función que cancela la espera (al desmontar).
export function dismissSplashWhenReady(): () => void {
  const root = document.getElementById('root')
  let settle: number | undefined
  let finish: number | undefined

  const stop = () => {
    observer?.disconnect()
    window.clearTimeout(settle)
    window.clearTimeout(maxWait)
    window.clearTimeout(finish)
  }
  const exitWhenMinShown = () => {
    observer?.disconnect()
    window.clearTimeout(settle)
    window.clearTimeout(maxWait)
    finish = window.setTimeout(dismissSplash, Math.max(0, MIN_SPLASH_MS - performance.now()))
  }
  const check = () => {
    window.clearTimeout(settle)
    if (!root?.querySelector(BUSY)) settle = window.setTimeout(exitWhenMinShown, SETTLE_MS)
  }

  const observer = root
    ? new MutationObserver(check)
    : undefined
  observer?.observe(root!, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy', 'data-loading'] })
  const maxWait = window.setTimeout(exitWhenMinShown, MAX_WAIT_MS)
  check()
  return stop
}
