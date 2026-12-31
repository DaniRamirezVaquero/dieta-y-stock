import { ChevronDown, TriangleAlert } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

type Props = {
  open: boolean
  onToggle: () => void
  // Qué pide atención («Faltan 80 g de pollo»); sin él, «Todo en orden».
  attention: string | null
  // Lo que conviene mirar sin ser una alarma (restos por revisar): en neutro, y solo si no hay `attention`.
  note?: string | null
  children: ReactNode
}

// Mejora 45 (2): stock, «a ojo», tanda y congelar, plegados. Se abre solos si algo necesita atención; el contenido
// sigue montado (conserva lo escrito) y plegado con `hidden`.
export function ReviewStock({ open, onToggle, attention, note = null, children }: Props) {
  const id = useId()
  const bodyId = `${id}-body`
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        className={cn(
          'flex min-h-[52px] items-center gap-2 rounded-card px-3.5 text-left text-section shadow-recipiente focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring dark:ring-1 dark:ring-border',
          attention ? 'bg-warning-soft text-warning-foreground' : 'bg-card',
        )}
        onClick={onToggle}
      >
        {attention && <TriangleAlert className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />}
        <span className="flex-1">Revisar stock</span>
        <span className={cn('text-label font-normal', !attention && 'text-muted-foreground')}>{attention ?? note ?? 'Todo en orden'}</span>
        <ChevronDown className={cn('size-5 shrink-0 transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} strokeWidth={1.9} aria-hidden />
      </button>
      <div id={bodyId} hidden={!open} className="flex flex-col gap-2">
        {children}
      </div>
    </div>
  )
}
