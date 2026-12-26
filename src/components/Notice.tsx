import { ChevronRight, type LucideIcon } from 'lucide-react'
import { Children, type ReactNode } from 'react'
import { Link, type To } from 'react-router'
import { cn } from '@/lib/utils'

// «attention» pide hacer algo (calabaza); «note» solo informa.
export type NoticeLevel = 'attention' | 'note'

type Props = {
  icon: LucideIcon
  level?: NoticeLevel
  title: ReactNode
  detail?: ReactNode
  // Acción debajo del texto. Con `to` u `onClick` la fila es la acción y los hijos, si los hay, quedan fuera de ella.
  children?: ReactNode
  to?: To
  // `state` de la navegación de `to`.
  state?: unknown
  onClick?: () => void
  // Sobre una tarjeta terminada (teñida), el círculo neutro va en superficie.
  onCard?: boolean
  // En la lista de «Hoy», título y detalle se recortan a dos líneas.
  clamp?: boolean
  className?: string
}

// La pieza común de los avisos: círculo con icono, título, detalle y, si lo hay, qué hacer.
export function Notice({ icon: Icon, level = 'attention', title, detail, children, to, state, onClick, onCard, clamp, className }: Props) {
  const circle = (
    <span
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-full',
        level === 'attention' ? 'bg-warning-soft text-warning' : cn('text-muted-foreground', onCard ? 'bg-card' : 'bg-secondary'),
      )}
    >
      <Icon className="size-5" strokeWidth={1.9} aria-hidden />
    </span>
  )
  const text = (
    <span className="flex min-w-0 flex-col gap-px tabular-nums">
      <span className={cn('text-body leading-snug font-[650] break-words text-foreground', clamp && 'line-clamp-2')}>{title}</span>
      {detail && (
        <>
          {/* El espacio separa las dos frases en el nombre accesible de la fila. */}{' '}
          <span className={cn('text-label font-normal break-words text-muted-foreground', clamp && 'line-clamp-2')}>{detail}</span>
        </>
      )}
    </span>
  )

  if (to !== undefined || onClick) {
    const rowClass =
      'flex min-h-11 w-full items-center gap-2.5 rounded-inner text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'
    const extra = Children.toArray(children)
    const content = (
      <>
        {circle}
        <span className="flex min-w-0 flex-1 flex-col">{text}</span>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      </>
    )
    const rowClassName = cn(rowClass, extra.length === 0 && className)
    const row =
      to !== undefined ? (
        <Link to={to} state={state} onClick={onClick} className={rowClassName}>
          {content}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={rowClassName}>
          {content}
        </button>
      )
    if (extra.length === 0) return row
    return (
      <div className={cn('flex flex-col gap-2', className)}>
        {row}
        {/* Alineados con el texto: el círculo (36 px) y el hueco (10 px). */}
        <div className="flex flex-col items-start gap-2 pl-[46px]">{extra}</div>
      </div>
    )
  }

  return (
    <div className={cn('flex items-start gap-2.5', className)}>
      {circle}
      <div className="flex min-h-9 min-w-0 flex-1 flex-col items-start justify-center gap-2">
        {text}
        {children}
      </div>
    </div>
  )
}
