import { Activity, ChevronDown, ChevronUp, Target, User, Utensils } from 'lucide-react'
import type { ReactNode } from 'react'
import { DrawnCheck } from '@/components/DrawnCheck'
import { cn } from '@/lib/utils'
import type { GroupId } from './profileGroups'

const ICONS: Record<GroupId, typeof Target> = { goal: Target, meals: Utensils, activity: Activity, data: User }

type ProfileGroupRowProps = {
  id: GroupId
  title: string
  // Los valores del grupo; abierto no se repiten.
  lines: string[]
  open?: boolean
  saved?: boolean
  // Sin él la fila es de solo lectura.
  onToggle?: () => void
  children?: ReactNode
}

export function ProfileGroupRow({ id, title, lines, open = false, saved = false, onToggle, children }: ProfileGroupRowProps) {
  const Icon = ICONS[id]
  const Chevron = open ? ChevronUp : ChevronDown
  const content = (
    <>
      <Icon className="mt-px size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center justify-between gap-2">
          <span className="text-body font-[650]">{title}</span>
          {saved && (
            <span role="status" className="flex items-center gap-1 text-label text-primary">
              <DrawnCheck />
              Guardado
            </span>
          )}
        </span>
        {!open &&
          lines.map((line, index) => (
            <span
              key={line}
              className={cn('text-sm font-normal tabular-nums [overflow-wrap:anywhere]', index > 0 && 'text-muted-foreground')}
            >
              {line}
            </span>
          ))}
      </span>
      {onToggle && <Chevron className={cn('size-5 shrink-0 text-muted-foreground', !open && 'self-center')} strokeWidth={1.9} aria-hidden />}
    </>
  )
  const layout = 'flex min-h-12 w-full items-start gap-3 py-3 text-left'

  return (
    <div>
      <h3>
        {onToggle ? (
          <button
            type="button"
            id={`profile-group-${id}`}
            aria-expanded={open}
            onClick={onToggle}
            className={cn(layout, 'rounded-inner focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring')}
          >
            {content}
          </button>
        ) : (
          <span className={layout}>{content}</span>
        )}
      </h3>
      {children}
    </div>
  )
}
