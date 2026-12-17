import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type FoldSectionProps = {
  id: string
  icon?: ReactNode
  title: string
  // h3 para un plegable dentro de una sección que ya tiene su h2.
  headingLevel?: 'h2' | 'h3'
  // Texto corto a la derecha de la cabecera («faltan 5»); describe el botón para lectores de pantalla.
  summary?: string
  open: boolean
  onToggle: () => void
  // El contenido llega hasta los bordes de la tarjeta (filas que se deslizan); cada parte pone su margen.
  bleed?: boolean
  children: ReactNode
}

// Sección plegable con animación de altura (grid 0fr → 1fr, sin medir nada). El contenido sigue montado
// al plegar, pero `inert` + `aria-hidden` lo sacan del foco y del árbol de accesibilidad. La cabecera es un
// encabezado normal y un botón que la cubre entera, nombrado por el título.
export function FoldSection({ id, icon, title, headingLevel: Heading = 'h2', summary, open, onToggle, bleed = false, children }: FoldSectionProps) {
  const headingId = `${id}-title`
  const summaryId = `${id}-summary`
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-card bg-card p-3.5 shadow-recipiente dark:ring-1 dark:ring-border"
    >
      <div className="relative flex min-h-11 items-center justify-between gap-2">
        <Heading id={headingId} className={cn('flex items-center gap-2', Heading === 'h2' ? 'text-section' : 'text-body font-[650]')}>
          {icon}
          {title}
        </Heading>
        <span className="flex items-center gap-2">
          {summary && (
            <span id={summaryId} className="text-label tabular-nums text-muted-foreground">
              {summary}
            </span>
          )}
          <ChevronDown
            className={cn('size-5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')}
            strokeWidth={1.9}
            aria-hidden
          />
        </span>
        <button
          type="button"
          aria-expanded={open}
          aria-labelledby={headingId}
          aria-describedby={summary ? summaryId : undefined}
          className="absolute inset-0 rounded-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          onClick={onToggle}
        />
      </div>
      <div
        inert={!open}
        aria-hidden={!open}
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
          bleed && '-mx-3.5',
        )}
      >
        <div className="min-h-0 overflow-hidden">{children}</div>
      </div>
    </section>
  )
}
