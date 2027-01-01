import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { CLOSE_MS, EASE_ENTER, fitPanel, OPEN_MS, stillMotion, SWAP_MS } from './rowMotion'

const STILL_MS = 150
const FADE_IN_MS = 200
const FADE_OUT_MS = 160
// Al cambiar de panel: lo viejo se va antes de que entre lo nuevo, para que nunca se superpongan los textos.
const OLD_MS = 90
const NEW_DELAY_MS = 80
const NEW_MS = 180

// La caja tintada de cada panel (`data-panel-box`).
const boxOf = (element: HTMLElement | null) => element?.querySelector<HTMLElement>(':scope > [data-panel-box]') ?? null

function fade(box: HTMLElement | null, from: number, to: number, duration: number, delay = 0, fill: FillMode = 'backwards'): Animation[] {
  return [...(box?.children ?? [])].map((child) => child.animate([{ opacity: from }, { opacity: to }], { duration, delay, easing: 'ease-out', fill }))
}

const heights = (from: number, to: number) => [
  { height: `${Math.max(0, from)}px`, overflow: 'clip' },
  { height: `${Math.max(0, to)}px`, overflow: 'clip' },
]

export type PanelFrameHandle = {
  // Antes de pasar de un panel a otro: guarda lo que se ve para fundirlo.
  snapshot: () => void
}

// El panel bajo la fila (#309, #283): la caja crece y mengua con su borde redondeado, recortando el contenido, y solo
// el contenido funde. Al pasar de uno a otro (`signal`) se anima una sola altura. Al cerrarse enseña lo último hasta
// terminar, ya sin foco ni toques. Con «reducir movimiento», la altura cambia al momento y el contenido funde.
export function RowPanelFrame({ signal, children, ref }: { signal: string | null; children: ReactNode; ref?: Ref<PanelFrameHandle> }) {
  const open = signal !== null
  const [mounted, setMounted] = useState(open)
  const last = useRef(children)
  if (open) last.current = children
  if (open && !mounted) setMounted(true)

  const node = useRef<HTMLDivElement>(null)
  const previous = useRef<{ signal: string | null; height: number }>({ signal, height: 0 })
  const running = useRef<Animation[]>([])
  const ghost = useRef<HTMLElement | null>(null)

  useImperativeHandle(ref, () => ({
    snapshot() {
      const box = boxOf(node.current)
      if (!box) return
      const copy = box.cloneNode(true) as HTMLElement
      // La copia es solo un dibujo: sin ids ni nombres que choquen con lo de verdad.
      for (const element of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
        for (const name of ['id', 'name', 'for', 'role', 'aria-label', 'data-panel-box']) element.removeAttribute(name)
      }
      copy.inert = true
      copy.setAttribute('aria-hidden', 'true')
      Object.assign(copy.style, { position: 'absolute', top: '0', left: '0', right: '0', margin: '0', background: 'transparent' })
      ghost.current = copy
    },
  }))

  // Lo que mide lo abierto, aunque cambie por dentro sin que este componente se entere.
  useEffect(() => {
    const element = node.current
    if (!element || typeof ResizeObserver !== 'function') return
    const observer = new ResizeObserver(() => {
      if (!running.current.some((animation) => animation.playState === 'running')) previous.current.height = element.offsetHeight
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [mounted])

  useLayoutEffect(() => {
    const element = node.current
    const before = previous.current
    const copy = ghost.current
    ghost.current = null
    if (!element) {
      previous.current = { signal, height: 0 }
      return
    }
    if (before.signal === signal) {
      previous.current.height = element.offsetHeight
      return
    }
    const from = running.current.some((animation) => animation.playState === 'running') ? element.offsetHeight : before.height
    for (const animation of running.current) animation.cancel()
    running.current = []
    const height = element.offsetHeight
    previous.current = { signal, height }
    const still = stillMotion()
    const animate = height > 0 && typeof element.animate === 'function'
    const box = boxOf(element)
    // Lo que la caja no ocupa del hueco (su separación con lo de abajo).
    const margin = box ? height - box.offsetHeight : 0
    const swap = before.signal !== null && signal !== null
    if (signal !== null) fitPanel(element, height, swap ? SWAP_MS : OPEN_MS)
    if (signal === null) {
      if (!animate || still) return setMounted(false)
      const options = { duration: CLOSE_MS, easing: EASE_ENTER, fill: 'forwards' } as const
      const closing = element.animate(heights(from, 0), options)
      closing.onfinish = () => setMounted(false)
      running.current = [closing, ...(box ? [box.animate(heights(from - margin, 0), options)] : []), ...fade(box, 1, 0, FADE_OUT_MS, 0, 'forwards')]
      return
    }
    if (!animate) return
    if (still) {
      running.current = fade(box, 0, 1, STILL_MS)
      return
    }
    const options = { duration: swap ? SWAP_MS : OPEN_MS, easing: EASE_ENTER }
    running.current = [
      element.animate(heights(from, height), options),
      ...(box ? [box.animate(heights(from - margin, height - margin), options)] : []),
      ...(swap ? fade(box, 0, 1, NEW_MS, NEW_DELAY_MS) : fade(box, 0, 1, FADE_IN_MS)),
    ]
    if (swap && copy) {
      element.append(copy)
      const leaving = copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OLD_MS, easing: 'ease-out', fill: 'forwards' })
      leaving.onfinish = () => copy.remove()
      leaving.oncancel = () => copy.remove()
      running.current.push(leaving)
    }
  })

  if (!open && !mounted) return null
  return (
    <div ref={node} inert={!open} aria-hidden={open ? undefined : true} className="relative flow-root">
      {open ? children : last.current}
    </div>
  )
}
