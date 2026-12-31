import { ChevronDown, ChevronRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, type To } from 'react-router'
import { cn } from '@/lib/utils'

type Props = {
  icon: LucideIcon
  // Pide hacer algo: el icono va en calabaza.
  urgent?: boolean
  name: ReactNode
  detail?: ReactNode
  // Solo una frase, en Label: nada que hacer con ella.
  note?: boolean
  // La fila es un enlace (con chevron)…
  to?: To
  state?: unknown
  // …o despliega algo debajo.
  expanded?: boolean
  controls?: string
  onToggle?: () => void
  // A la derecha, en la misma fila. Si es un bloque a todo el ancho (una pregunta), baja a su propia línea.
  action?: ReactNode
  nameId?: string
  role?: 'status'
  // Debajo de la fila, a todo el ancho.
  children?: ReactNode
}

const ICON_CLASS = 'size-[18px] shrink-0'
const MAIN_CLASS = 'flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-inner text-left'
const FOCUS_CLASS = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

// Un aviso dentro de la tarjeta de comida: una fila baja que no pesa más que la comida.
export function MealNoticeRow({ icon: Icon, urgent, name, detail, note, to, state, expanded, controls, onToggle, action, nameId, role, children }: Props) {
  const Chevron = to !== undefined ? ChevronRight : ChevronDown
  const content = (
    <>
      <Icon className={cn(ICON_CLASS, urgent ? 'text-warning' : 'text-muted-foreground')} strokeWidth={1.9} aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col gap-px py-1 tabular-nums">
        <span id={nameId} className={cn('break-words', note ? 'text-label font-normal text-muted-foreground' : 'text-body leading-snug text-foreground')}>
          {name}
        </span>
        {detail && (
          <>
            {/* El espacio separa las dos frases en el nombre accesible de la fila. */}{' '}
            <span className="text-label font-normal break-words text-muted-foreground">{detail}</span>
          </>
        )}
      </span>
      {(to !== undefined || (onToggle && !action)) && (
        <Chevron className={cn(ICON_CLASS, 'text-muted-foreground', expanded && 'rotate-180')} strokeWidth={1.9} aria-hidden />
      )}
    </>
  )

  return (
    <div role={role} className="flex flex-col">
      <div className="flex min-h-12 flex-wrap items-center gap-x-1">
        {to !== undefined ? (
          <Link to={to} state={state} className={cn(MAIN_CLASS, FOCUS_CLASS)}>
            {content}
          </Link>
        ) : onToggle ? (
          <button type="button" aria-expanded={expanded} aria-controls={controls} onClick={onToggle} className={cn(MAIN_CLASS, FOCUS_CLASS)}>
            {content}
          </button>
        ) : (
          <div className={MAIN_CLASS}>{content}</div>
        )}
        {action}
      </div>
      {children}
    </div>
  )
}

// La acción de una fila: texto en albahaca, sin caja.
export const ROW_ACTION_CLASS = 'min-h-11 shrink-0 pr-0 pl-2 text-primary hover:text-primary'
