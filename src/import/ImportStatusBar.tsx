import { CircleCheck, LoaderCircle, TriangleAlert, X } from 'lucide-react'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { ProgressBar } from '@/components/ProgressBar'
import { Button, buttonVariants } from '@/components/ui/button'
import { currentPhase } from '@/lib/dietImportProgress'
import { cn } from '@/lib/utils'
import { ROUTES } from '@/routes/paths'
import { useAutoImport } from './useAutoImport'
import { useElapsed } from './useElapsed'

// Recipiente de la franja: fila compacta (≈ 56 px) con la barra fina pegada al borde inferior.
const BAR_CLASS = 'relative overflow-hidden rounded-card p-1.5 pl-3 shadow-recipiente dark:ring-1 dark:ring-border'

// Pegajosa y con fondo sólido: «Hoy» desplaza la pantalla hasta la comida actual y la franja no debe quedar fuera de la vista.
function Sticky({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  // Su alto real, para que lo demás que se pega arriba quede debajo y no tapado.
  useLayoutEffect(() => {
    const node = ref.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const root = document.documentElement.style
    const measure = () => root.setProperty('--import-bar-height', `${node.offsetHeight}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => {
      observer.disconnect()
      root.removeProperty('--import-bar-height')
    }
  }, [])
  return (
    <div ref={ref} className="sticky top-0 z-10 -mx-4 -mt-2 mb-2 bg-background px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
      {children}
    </div>
  )
}

const linkClass = (primary: boolean) => cn(buttonVariants({ variant: primary ? 'default' : 'outline' }), 'shrink-0')

// Franja encima del contenido de las demás pantallas mientras hay una importación en marcha o por revisar.
export function ImportStatusBar() {
  const { state, consume } = useAutoImport()
  const { pathname } = useLocation()
  const elapsed = useElapsed(state.phase === 'idle' ? undefined : state.startedAt)
  if (state.phase === 'idle' || pathname === ROUTES.importDiet) return null

  if (state.phase === 'failed') {
    return (
      <Sticky>
        <div role="alert" className="flex flex-col rounded-card bg-warning-soft p-1.5 pl-3 text-body text-warning-foreground">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <p className="flex items-center gap-2">
              <TriangleAlert className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
              <strong>Importación de la dieta</strong>
            </p>
            <span className="flex shrink-0 items-center gap-1">
              <Link to={ROUTES.importDiet} className={linkClass(false)}>
                Ver el error
              </Link>
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Descartar el aviso" onClick={consume}>
                <X strokeWidth={1.9} aria-hidden />
              </Button>
            </span>
          </div>
          <p className="line-clamp-2 pr-1.5 pb-1.5 pl-7">{state.message}</p>
        </div>
      </Sticky>
    )
  }

  if (state.phase === 'ready') {
    return (
      <Sticky>
        <div className={cn(BAR_CLASS, 'flex min-h-14 items-center justify-between gap-2 bg-accent text-accent-foreground')}>
          <p role="status" className="flex items-center gap-2 text-body">
            <CircleCheck className="size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
            <span className="min-w-0">
              Dieta leída. Ya puedes revisarla.
              {state.fileName && <span className="block truncate text-label text-muted-foreground">{state.fileName}</span>}
            </span>
          </p>
          <Link to={ROUTES.importDiet} className={linkClass(true)}>
            Revisar
          </Link>
        </div>
      </Sticky>
    )
  }

  const working = state.phase === 'working'
  return (
    <Sticky>
      <div className={cn(BAR_CLASS, 'flex min-h-14 items-center justify-between gap-2 bg-card text-card-foreground')}>
        <p className="flex min-w-0 items-center gap-2 text-body">
          <LoaderCircle className="size-5 shrink-0 motion-safe:animate-spin" strokeWidth={1.9} aria-hidden />
          <span role="status">Importando la dieta</span>
          {working && (
            <span className="truncate tabular-nums text-muted-foreground">
              {[state.waiting ? 'Esperando respuesta…' : currentPhase(state.phases)?.label, elapsed].filter(Boolean).join(' · ')}
            </span>
          )}
        </p>
        <Link to={ROUTES.importDiet} className={linkClass(false)}>
          Ver
        </Link>
        <ProgressBar
          label="Progreso de la importación"
          done={working ? state.done : undefined}
          total={working ? state.total : undefined}
          className="absolute inset-x-0 bottom-0 h-1 rounded-none"
        />
      </div>
    </Sticky>
  )
}
