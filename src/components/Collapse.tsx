import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type CollapseProps = {
  id?: string
  open: boolean
  // Sin animación: al abrir para llevar el foco, la altura final ya tiene que estar.
  instant?: boolean
  className?: string
  children: ReactNode
}

// Plegado con animación de altura (grid 0fr → 1fr, sin medir nada). El contenido sigue montado al plegar,
// pero `inert` + `aria-hidden` lo sacan del foco y del árbol de accesibilidad.
export function Collapse({ id, open, instant = false, className, children }: CollapseProps) {
  return (
    <div
      id={id}
      inert={!open}
      aria-hidden={!open}
      className={cn(
        'grid ease-enter motion-reduce:transition-none',
        !instant && 'transition-[grid-template-rows] duration-200',
        open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        className,
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
