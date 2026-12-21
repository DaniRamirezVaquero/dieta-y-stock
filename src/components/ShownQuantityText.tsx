import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { ShownQuantity } from '@/lib/text'
import { cn } from '@/lib/utils'

type Props = {
  quantity: ShownQuantity
  className?: string
  // Hacia qué lado crece el popover: en cifras pegadas al borde derecho crece hacia la izquierda
  // («end», por defecto) y en las de la izquierda, hacia la derecha («start»), para no salirse a 390 px.
  align?: 'start' | 'end'
  // Cómo se pinta la cifra visible si quien la enseña distingue cifra y unidad; por defecto, el texto tal cual.
  children?: ReactNode
}

// Una cantidad en unidad casera con los gramos ocultos (mejora 129, revisada el 21-12-2026): se ve solo
// «1½ puñados» y al tocarla un popover enseña la equivalencia («1½ puñados = 45 g»). Sin gramos definidos
// (o ya en gramos) es texto sin más, sin botón ni equivalencia inventada. El área tocable es de 44 px de
// alto con margen negativo, para no estirar la fila en la que vive; el popover es absoluto, así que no
// bloquea el scroll y se mueve con la página. Se cierra tocando fuera, con Escape o tocando otra vez.
export function ShownQuantityText({ quantity, className, align = 'end', children }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLSpanElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const popoverId = useId()

  useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  if (quantity.gramsText === null) return <span className={className}>{children ?? quantity.text}</span>

  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }

  return (
    <span
      ref={root}
      className="relative inline-flex"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        event.stopPropagation()
        close()
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={`Ver gramos equivalentes: ${quantity.text}`}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          '-my-2.5 inline-flex min-h-11 cursor-pointer items-center gap-1 underline decoration-dotted decoration-muted-foreground/60 underline-offset-4',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
          className,
        )}
      >
        {children ?? quantity.text}
      </button>
      {open && (
        <span
          id={popoverId}
          role="tooltip"
          className={cn(
            'absolute top-full z-20 mt-0.5 rounded-inner bg-card px-3 py-2 text-body font-[650] whitespace-nowrap text-foreground shadow-flotante ring-1 ring-border',
            align === 'end' ? 'right-0' : 'left-0',
          )}
        >
          {quantity.text} = {quantity.gramsText}
        </span>
      )}
    </span>
  )
}
