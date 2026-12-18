import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

type FoldProps = {
  title: ReactNode
  // Una línea bajo el título que dice qué hay dentro sin abrirlo.
  summary?: ReactNode
  children: ReactNode
  defaultOpen?: boolean
  // Estilo del título: el de una sección o, dentro de otra, el de un subtítulo.
  titleClass?: string
  className?: string
}

// Plegable de solo lectura: el contenido no se pinta hasta abrirlo (el menú de una dieta tiene cientos de filas).
export function Fold({ title, summary, children, defaultOpen = false, titleClass = 'text-section', className }: FoldProps) {
  const [open, setOpen] = useState(defaultOpen)
  const bodyId = useId()
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center gap-3 rounded-control text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`flex flex-wrap items-center gap-x-2 break-words ${titleClass}`}>{title}</span>
          {summary && <span className="text-label font-normal text-muted-foreground tabular-nums">{summary}</span>}
        </span>
        <ChevronDown className={`size-5 shrink-0 text-muted-foreground ${open ? 'rotate-180' : ''}`} strokeWidth={1.9} aria-hidden />
      </button>
      {open && (
        <div id={bodyId} className="flex flex-col gap-2 pt-1">
          {children}
        </div>
      )}
    </div>
  )
}
