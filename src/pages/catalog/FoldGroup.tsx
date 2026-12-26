import { ChevronDown } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

type FoldGroupProps = {
  title: string
  summary: string
  // Falta algo dentro: el resumen sale en rojo.
  alert?: boolean
  open: boolean
  onToggle: () => void
  children: ReactNode
}

// Grupo plegable de «Más ajustes». El panel sigue montado (solo oculto): los campos conservan su estado y el foco
// puede llegar a ellos en cuanto el grupo se abre por un error.
export function FoldGroup({ title, summary, alert = false, open, onToggle, children }: FoldGroupProps) {
  const id = useId()
  const panelId = `${id}-panel`
  const summaryId = `${id}-summary`
  return (
    <div className="border-t border-border first-of-type:border-t-0">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-labelledby={`${id}-title`}
          aria-describedby={summaryId}
          onClick={onToggle}
          className="flex min-h-15 w-full items-center gap-3 rounded-control py-2 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span id={`${id}-title`} className="text-body font-[650]">
              {title}
            </span>
            <span
              id={summaryId}
              className={cn(
                'truncate text-label tabular-nums',
                alert ? 'font-[650] text-destructive' : 'font-normal text-muted-foreground',
              )}
            >
              {summary}
            </span>
          </span>
          <ChevronDown
            className={cn('size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')}
            strokeWidth={1.9}
            aria-hidden
          />
        </button>
      </h3>
      <div id={panelId} hidden={!open} className="flex flex-col gap-4 pt-1 pb-5">
        {children}
      </div>
    </div>
  )
}
