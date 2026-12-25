import { useLayoutEffect, useRef } from 'react'
import { whenUncovered } from '@/lib/splash'

const EASE_ENTER = 'cubic-bezier(0.16, 1, 0.3, 1)'
const MS = 280
const STAGGER_MS = 40
const MAX_DELAY_MS = 200

// Lo que ya tiene su propia entrada (escalonado, cambio de día, tapa al confirmar) o sigue cargando no se anima otra vez.
const hasOwnEntrance = (element: Element) =>
  element.matches('.stagger-in, [data-skeleton]') || element.querySelector('.confirm-lid') !== null || element.getAnimations().length > 0

// La pantalla recién abierta con una pestaña entra desde su lado. Se gasta: lo que cargue después en ella solo sube.
function takeTabDirection(parent: Element): string | null {
  const tab = parent.closest('[data-tab-enter]')
  const direction = tab?.getAttribute('data-tab-enter') ?? null
  tab?.removeAttribute('data-tab-enter')
  return direction
}

function reveal(parent: Element, elements: Element[]) {
  const direction = takeTabDirection(parent)
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const from = direction === 'forward' ? 'translateX(24px)' : direction === 'back' ? 'translateX(-24px)' : 'translateY(10px)'
  elements
    .filter((element) => typeof element.animate === 'function' && !hasOwnEntrance(element))
    .forEach((element, index) => {
      const animation = element.animate(still ? { opacity: [0, 1] } : { opacity: [0, 1], transform: [from, 'none'] }, {
        duration: MS,
        delay: Math.min(index * STAGGER_MS, MAX_DELAY_MS),
        easing: EASE_ENTER,
        fill: 'backwards',
      })
      animation.pause()
      whenUncovered(() => animation.play())
    })
}

// Al irse un esqueleto, lo que ocupa su sitio entra con un fundido (issue 109): la entrada de la pantalla ya se gastó
// mientras cargaba. Solo cuenta lo nuevo desde la posición del esqueleto: la cabecera no se repite.
export function useRevealOnLeave() {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const frame = ref.current
    return () => {
      const parent = frame?.parentElement
      if (!frame || !parent) return
      const before = new Set(parent.children)
      const position = [...parent.children].indexOf(frame)
      // Tras el mismo commit de React y antes de pintar: lo nuevo no llega a verse sin animar.
      queueMicrotask(() => {
        if (frame.isConnected || !parent.isConnected) return
        reveal(parent, [...parent.children].slice(position).filter((element) => !before.has(element)))
      })
    }
  }, [])
  return ref
}
