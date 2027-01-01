import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

const EASE_ENTER = 'cubic-bezier(0.16, 1, 0.3, 1)'
const OPEN_MS = 340
const CLOSE_MS = 220
const FADE_MS = 150

// El panel bajo la fila (#309): se abre y se recoge en altura y, al pasar de uno a otro (`signal`), se anima una sola
// altura, sin recogerse antes de crecer. Al cerrarse enseña lo último hasta terminar, ya sin foco ni toques. Con
// «reducir movimiento», solo fundidos.
export function RowPanelFrame({ signal, children }: { signal: string | null; children: ReactNode }) {
  const open = signal !== null
  const [mounted, setMounted] = useState(open)
  const last = useRef(children)
  if (open) last.current = children
  if (open && !mounted) setMounted(true)

  const node = useRef<HTMLDivElement>(null)
  const previous = useRef<{ signal: string | null; height: number }>({ signal, height: 0 })
  const running = useRef<Animation | null>(null)

  useLayoutEffect(() => {
    const element = node.current
    const before = previous.current
    if (!element) {
      previous.current = { signal, height: 0 }
      return
    }
    if (before.signal === signal) {
      previous.current.height = element.offsetHeight
      return
    }
    const from = running.current?.playState === 'running' ? element.offsetHeight : before.height
    running.current?.cancel()
    running.current = null
    const height = element.offsetHeight
    previous.current = { signal, height }
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const animate = height > 0 && typeof element.animate === 'function'
    if (signal === null) {
      if (!animate) return setMounted(false)
      running.current = element.animate(
        still
          ? [{ opacity: 1 }, { opacity: 0 }]
          : [
              { height: `${from}px`, overflow: 'clip' },
              { height: '0px', overflow: 'clip' },
            ],
        { duration: still ? FADE_MS : CLOSE_MS, easing: still ? 'ease-out' : EASE_ENTER, fill: 'forwards' },
      )
      running.current.onfinish = () => setMounted(false)
      return
    }
    if (!animate) return
    // Entre paneles, con «reducir movimiento», el contenido cambia sin más.
    if (still && before.signal !== null) return
    running.current = element.animate(
      still
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { height: `${from}px`, overflow: 'clip' },
            { height: `${height}px`, overflow: 'clip' },
          ],
      { duration: still ? FADE_MS : OPEN_MS, easing: still ? 'ease-out' : EASE_ENTER },
    )
  })

  if (!open && !mounted) return null
  return (
    <div ref={node} inert={!open} aria-hidden={open ? undefined : true} className="flow-root">
      {open ? children : last.current}
    </div>
  )
}
