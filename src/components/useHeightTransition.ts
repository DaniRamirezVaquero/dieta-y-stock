import { useLayoutEffect, useRef, type RefObject } from 'react'

const EASE_ENTER = 'cubic-bezier(0.16, 1, 0.3, 1)'
// Recoger es más rápido que abrir.
const OPEN_MS = 340
const CLOSE_MS = 220

// Cuando cambia `signal` (plegar, desplegar, cambiar de vista), la altura pasa de la anterior a la nueva en vez de
// saltar. Tocar a mitad parte de la altura que se ve. Con «reducir movimiento» no se anima.
export function useHeightTransition(ref: RefObject<HTMLElement | null>, signal: string) {
  const last = useRef<{ signal: string; height: number } | null>(null)
  const running = useRef<Animation | null>(null)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const previous = last.current
    const changed = previous !== null && previous.signal !== signal
    let from = previous?.height ?? 0
    if (changed && running.current?.playState === 'running') from = node.offsetHeight
    if (changed) running.current?.cancel()
    else if (running.current?.playState === 'running') return
    const to = node.offsetHeight
    last.current = { signal, height: to }
    if (!changed || from === to || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    // Solo al crecer hay contenido que recortar; al recoger, recortar se comería la pestaña de la tapa.
    const overflow = to > from ? 'clip' : 'visible'
    running.current =
      node.animate?.(
        [
          { height: `${from}px`, overflow },
          { height: `${to}px`, overflow },
        ],
        { duration: to > from ? OPEN_MS : CLOSE_MS, easing: EASE_ENTER },
      ) ?? null
  })
}
