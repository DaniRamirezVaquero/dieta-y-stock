// El movimiento de los paneles de «Compra» (issue 283): la fila tocada no se mueve aunque se cierre otro panel por
// encima, y si el suyo no cabe sobre la barra inferior la lista sube lo justo en el mismo movimiento.
export const OPEN_MS = 260
export const CLOSE_MS = 200
export const SWAP_MS = 240
export const EASE_ENTER = 'cubic-bezier(0.16, 1, 0.3, 1)'
// Aire que queda entre el panel y la barra de abajo, y entre la fila y el borde de arriba.
const GAP = 12

export const stillMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

// La curva de `EASE_ENTER`, para llevar el desplazamiento al mismo ritmo que la altura.
function easeEnter(time: number): number {
  const at = (a: number, b: number, s: number) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s
  let low = 0
  let high = 1
  for (let step = 0; step < 16; step++) {
    const middle = (low + high) / 2
    if (at(0.16, 0.3, middle) < time) low = middle
    else high = middle
  }
  return at(1, 1, (low + high) / 2)
}

type Motion = { row: HTMLElement; top: number; bring: number; ms: number; stop: () => void }

// Solo manda el último movimiento empezado.
let current: Motion | null = null

// Se llama antes de abrir, cambiar o cerrar un panel: recuerda dónde está la fila tocada y la sostiene ahí.
export function holdRow(row: HTMLElement | null) {
  current?.stop()
  if (!row || typeof window.requestAnimationFrame !== 'function') return
  const root = document.documentElement
  let frame = 0
  let started: number | null = null
  const stop = () => {
    window.cancelAnimationFrame(frame)
    window.removeEventListener('touchmove', stop)
    window.removeEventListener('wheel', stop)
    root.style.overflowAnchor = ''
    if (current === motion) current = null
  }
  const motion: Motion = { row, top: row.getBoundingClientRect().top, bring: 0, ms: stillMotion() ? 0 : SWAP_MS, stop }
  const tick = (now: number) => {
    // Una fila que se está yendo no sirve de referencia.
    if (!row.isConnected || row.closest('[inert], [data-out]')) return stop()
    started ??= now
    const time = motion.ms === 0 ? 1 : Math.min(1, Math.max(0, (now - started) / motion.ms))
    const drift = row.getBoundingClientRect().top - (motion.top - motion.bring * (time === 1 ? 1 : easeEnter(time)))
    if (Math.abs(drift) > 0.4) window.scrollBy(0, drift)
    if (time === 1) return stop()
    frame = window.requestAnimationFrame(tick)
  }
  current = motion
  // Si la persona desplaza la página, se deja de corregir.
  window.addEventListener('touchmove', stop, { passive: true })
  window.addEventListener('wheel', stop, { passive: true })
  root.style.overflowAnchor = 'none'
  frame = window.requestAnimationFrame(tick)
}

// Lo que tapa la lista por abajo: la navegación y, si está, el pie de «Guardar la compra».
function bottomLimit(): number {
  const covers = [...document.querySelectorAll<HTMLElement>('nav[aria-label="Principal"], [data-save-bar]')]
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.height > 0)
  return Math.min(window.innerHeight, ...covers.map((box) => box.top)) - GAP
}

// El panel que se abre dice cuánto va a medir: la lista sube lo justo para que quepa, sin sacar la fila por arriba.
export function fitPanel(panel: HTMLElement, height: number, ms: number) {
  if (!current || !current.row.contains(panel)) return
  const offset = panel.getBoundingClientRect().top - current.row.getBoundingClientRect().top
  const overflow = current.top + offset + height - bottomLimit()
  current.bring = Math.max(0, Math.min(overflow, current.top - GAP))
  if (current.ms > 0) current.ms = ms
}
