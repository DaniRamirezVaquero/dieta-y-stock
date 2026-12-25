// Pantalla de carga de index.html (#splash): se queda en bucle hasta que la app está lista y entonces se funde y se
// retira del DOM. Idempotente: llamarla de nuevo, o sin pantalla de carga, no hace nada.
const EXIT_FALLBACK_MS = 600
const UNCOVERED_EVENT = 'splash:uncovered'

function uncover(splash: HTMLElement) {
  if (splash.classList.contains('s-open')) return
  splash.classList.add('s-open')
  document.dispatchEvent(new Event(UNCOVERED_EVENT))
}

// Ejecuta `run` cuando la pantalla de carga ya no tapa la app (en el acto si no la hay): una entrada que se anima
// debajo no la ve nadie. Las de CSS esperan con la regla de `#splash:not(.s-open)` en index.css. Devuelve cómo cancelar.
export function whenUncovered(run: () => void): () => void {
  const splash = document.getElementById('splash')
  if (!splash || splash.classList.contains('s-open')) {
    run()
    return () => {}
  }
  document.addEventListener(UNCOVERED_EVENT, run, { once: true })
  return () => document.removeEventListener(UNCOVERED_EVENT, run)
}

export function dismissSplash(): void {
  const splash = document.getElementById('splash')
  if (!splash || splash.classList.contains('s-exit')) return
  splash.classList.add('s-exit')
  // El fundido es corto y empieza ya: lo de debajo entra a la vez.
  uncover(splash)
  // La animación de salida acaba en el propio contenedor (los hijos también emiten animationend).
  splash.addEventListener('animationend', (event) => {
    if (event.target === splash) splash.remove()
  })
  // Sin animación (pestaña en segundo plano, movimiento reducido en algunos motores) no habría animationend.
  window.setTimeout(() => splash.remove(), EXIT_FALLBACK_MS)
}

// La pantalla de carga no se retira en cuanto la sesión se resuelve: debajo la pantalla aún está cargando sus datos
// y se vería vacía. Se espera a que no quede ningún esqueleto (`data-skeleton`) ni `aria-busy`, y ni un momento más.
const SETTLE_MS = 150
const MAX_WAIT_MS = 4000
const BUSY = '[data-skeleton], [aria-busy="true"]'

// Devuelve la función que cancela la espera (al desmontar).
export function dismissSplashWhenReady(): () => void {
  const root = document.getElementById('root')
  let settle: number | undefined

  const stop = () => {
    observer?.disconnect()
    window.clearTimeout(settle)
    window.clearTimeout(maxWait)
  }
  const exit = () => {
    stop()
    dismissSplash()
  }
  const check = () => {
    window.clearTimeout(settle)
    if (!root?.querySelector(BUSY)) settle = window.setTimeout(exit, SETTLE_MS)
  }

  const observer = root
    ? new MutationObserver(check)
    : undefined
  observer?.observe(root!, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy', 'data-skeleton'] })
  const maxWait = window.setTimeout(exit, MAX_WAIT_MS)
  check()
  return stop
}
