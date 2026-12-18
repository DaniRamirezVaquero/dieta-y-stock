import { Check, Circle, LoaderCircle, TriangleAlert } from 'lucide-react'
import type { Phase } from '@/lib/dietImportProgress'
import { cn } from '@/lib/utils'

const STATUS_TEXT: Record<Phase['status'], string> = { done: 'hecho', active: 'en curso', pending: 'pendiente', failed: 'falta' }

// Las fases de la importación en palabras de la persona: lo leído, lo que se está leyendo y lo que falta.
export function ImportProgressList({ phases, className }: { phases: readonly Phase[]; className?: string }) {
  return (
    <ol aria-label="Fases de la importación" className={cn('flex flex-col', className)}>
      {phases.map((phase) => (
        <li key={phase.id} aria-current={phase.status === 'active' ? 'step' : undefined} className="flex min-h-9 items-center gap-2.5 text-body">
          {phase.status === 'done' && <Check className="size-5 shrink-0 text-primary" strokeWidth={2} aria-hidden />}
          {phase.status === 'active' && <LoaderCircle className="size-5 shrink-0 text-primary motion-safe:animate-spin" strokeWidth={1.9} aria-hidden />}
          {phase.status === 'pending' && <Circle className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.6} aria-hidden />}
          {phase.status === 'failed' && <TriangleAlert className="size-5 shrink-0 text-warning-foreground" strokeWidth={1.9} aria-hidden />}
          <span className={cn('min-w-0 break-words', phase.status === 'pending' && 'text-muted-foreground', phase.status === 'active' && 'font-medium')}>
            {phase.label}
          </span>
          <span className="sr-only">: {STATUS_TEXT[phase.status]}</span>
        </li>
      ))}
    </ol>
  )
}
