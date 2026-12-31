import { useLayoutEffect, useRef, type RefObject } from 'react'

const MS = 450

// Un pulso de opacidad (nada se desplaza, así que vale también con «reducir movimiento»).
export function pulse(element: Element | null) {
  element?.animate?.({ opacity: [0.35, 1] }, { duration: MS, easing: 'ease-out' })
}

// «Deshacer» cambia datos que llegan después del toque: se arma al tocar y el pulso sale cuando cambia `signal`.
export function usePulseOnChange(ref: RefObject<Element | null>, signal: unknown): () => void {
  const armed = useRef(false)
  const last = useRef(signal)
  useLayoutEffect(() => {
    if (Object.is(last.current, signal)) return
    last.current = signal
    if (!armed.current) return
    armed.current = false
    pulse(ref.current)
  })
  return () => {
    armed.current = true
  }
}
