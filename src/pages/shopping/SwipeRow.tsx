import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from 'react'
import { cn } from '@/lib/utils'

const ACTION_WIDTH = 76
// Arrastre mínimo para abrir (o para cerrar), y lo que se mueve un dedo antes de saber hacia dónde va.
const THRESHOLD = 40
const SLOP = 8
// Hasta aquí sigue siendo un toque (un pulso tembloroso sobre la casilla): no se traga su clic.
const TAP_SLOP = 16

const TONE = {
  tint: 'bg-secondary text-secondary-foreground',
  primary: 'bg-primary text-primary-foreground',
  destructive: 'bg-destructive text-destructive-foreground',
} as const

export type SwipeAction = {
  text: string
  label: string
  icon: LucideIcon
  tone: keyof typeof TONE
  onClick: () => void
  disabled?: boolean
  // Si abre algo debajo de la fila: si está abierto y su id.
  expanded?: boolean
  controls?: string
  ref?: Ref<HTMLButtonElement>
}

type Drag = { id: number; x: number; y: number; from: number; horizontal: boolean }

type SwipeRowProps = {
  actions: readonly SwipeAction[]
  // Se ha abierto deslizando (para dejar de explicar el gesto).
  onSwiped: () => void
  children: ReactNode
}

// Deslizar a la izquierda descubre las acciones, como en Mail. Los botones están siempre en el DOM, tapados por la fila:
// con el teclado o un lector de pantalla se llega igual, y al recibir el foco la fila se abre sola.
export function SwipeRow({ actions, onSwiped, children }: SwipeRowProps) {
  const width = actions.length * ACTION_WIDTH
  const [open, setOpen] = useState(false)
  // Lo desplazada que va la fila mientras se arrastra; sin arrastre, manda `open`.
  const [dragged, setDragged] = useState<number | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const frontRef = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  // El clic con el que acaba un arrastre no es un toque: no debe marcar la casilla.
  const swallowClick = useRef(false)

  // Tocar o llevar el foco fuera la cierra; así tampoco quedan dos abiertas.
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
    }
  }, [open])

  // El gesto horizontal es de la fila. Si se lo queda el navegador, al soltar lo toma por un «lanzamiento» y se
  // come el siguiente toque para frenarlo: había que tocar dos veces cada botón. A mano porque React lo pone pasivo.
  useEffect(() => {
    const front = frontRef.current
    if (!front) return
    const keepGesture = (event: TouchEvent) => {
      const current = drag.current
      const touch = event.touches[0]
      if (!current || !touch || !event.cancelable) return
      if (Math.abs(touch.clientX - current.x) > Math.abs(touch.clientY - current.y)) event.preventDefault()
    }
    front.addEventListener('touchmove', keepGesture, { passive: false })
    return () => front.removeEventListener('touchmove', keepGesture)
  }, [])

  // El foco vuelve a la casilla cuando lo que lo tenía va a quedar tapado.
  const focusRow = () => rootRef.current?.querySelector('input')?.focus()

  function start(event: ReactPointerEvent) {
    swallowClick.current = false
    // Sin acciones no hay nada que descubrir. La estructura no cambia: si no, la casilla se volvería a montar.
    if (width === 0 || event.button > 0) return
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: open ? width : 0, horizontal: false }
  }

  function move(event: ReactPointerEvent) {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (!current.horizontal) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) return
      // Sobre todo vertical: es la página que se desplaza.
      if (Math.abs(dy) >= Math.abs(dx)) {
        drag.current = null
        return
      }
      current.horizontal = true
    }
    // Capturar el puntero se lleva el clic: solo cuando ya no es un toque.
    if (Math.abs(dx) > TAP_SLOP) event.currentTarget.setPointerCapture?.(event.pointerId)
    setDragged(Math.min(width, Math.max(0, current.from - dx)))
  }

  function end(event: ReactPointerEvent) {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    drag.current = null
    setDragged(null)
    if (!current.horizontal) {
      // Con las acciones a la vista, tocar la fila solo las cierra: no marca ni abre nada.
      swallowClick.current = current.from > 0
      return setOpen(false)
    }
    const dx = event.clientX - current.x
    swallowClick.current = current.from > 0 || Math.abs(dx) > TAP_SLOP
    const next = current.from === 0 ? -dx >= THRESHOLD : dx < THRESHOLD
    setOpen(next)
    if (next && current.from === 0) onSwiped()
  }

  function cancel() {
    drag.current = null
    setDragged(null)
  }

  function swallow(event: MouseEvent) {
    if (!swallowClick.current) return
    swallowClick.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !open) return
    event.stopPropagation()
    focusRow()
    setOpen(false)
  }

  const shift = width === 0 ? 0 : (dragged ?? (open ? width : 0))

  return (
    // `isolate`: el z-10 de la fila solo cuenta frente a sus botones, no frente a la barra de navegación.
    <div ref={rootRef} data-swipe data-open={open && width > 0} className="relative isolate overflow-hidden" onKeyDown={closeOnEscape}>
      <div
        ref={frontRef}
        data-swipe-front
        className={cn(
          'relative z-10 touch-pan-y touch-pinch-zoom bg-card',
          dragged === null && 'transition-transform duration-200 ease-standard motion-reduce:transition-none',
          shift > 0 && 'shadow-recipiente select-none',
        )}
        style={shift > 0 ? { transform: `translateX(-${shift}px)` } : undefined}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={cancel}
        onClickCapture={swallow}
        onKeyDownCapture={() => (swallowClick.current = false)}
      >
        {children}
      </div>
      <div
        className="absolute inset-y-0 right-0 flex"
        onFocus={() => setOpen(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
        }}
      >
        {actions.map(({ text, label, icon: Icon, tone, onClick, disabled, expanded, controls, ref }) => (
          <button
            key={text}
            ref={ref}
            type="button"
            disabled={disabled}
            aria-label={label}
            aria-expanded={expanded}
            aria-controls={controls}
            className={cn(
              // La raya separa dos botones del mismo color.
              'flex w-[4.75rem] border-card not-first:border-l flex-col items-center justify-center gap-1 text-xs font-[650] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-solid focus-visible:outline-current disabled:opacity-50',
              TONE[tone],
            )}
            onClick={() => {
              // Si cierra lo que ya estaba abierto, nada nuevo se lleva el foco.
              if (expanded) focusRow()
              setOpen(false)
              onClick()
            }}
          >
            <Icon className="size-5" strokeWidth={1.9} aria-hidden />
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}
