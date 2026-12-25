import { cn } from '@/lib/utils'

type SlidingPillProps = {
  // Posición de la opción elegida; -1 = ninguna.
  index: number
  count: number
  columns?: number
  // El relleno y la separación del carril, en píxeles.
  pad: number
  gap?: number
  className?: string
}

// El fondo de la opción elegida, que se desliza hasta la nueva (issue 109). Solo vale para carriles con opciones
// del mismo tamaño: la posición sale de cuentas, sin medir nada. El carril va en `relative` y sus botones también.
export function SlidingPill({ index, count, columns = count, pad, gap = 0, className }: SlidingPillProps) {
  if (index < 0 || count === 0) return null
  const rows = Math.ceil(count / columns)
  return (
    <span
      aria-hidden
      data-sliding-pill={index}
      className={cn('pointer-events-none absolute transition-transform duration-250 ease-enter motion-reduce:transition-none', className)}
      style={{
        left: pad,
        top: pad,
        width: `calc((100% - ${2 * pad + (columns - 1) * gap}px) / ${columns})`,
        height: `calc((100% - ${2 * pad + (rows - 1) * gap}px) / ${rows})`,
        transform: `translate(calc(${index % columns} * (100% + ${gap}px)), calc(${Math.floor(index / columns)} * (100% + ${gap}px)))`,
      }}
    />
  )
}
