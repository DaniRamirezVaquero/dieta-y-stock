import { ChevronLeft, ChevronRight, FileText, Printer } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { slideIn } from '@/components/motion'
import { PrintPlanSkeleton } from '@/components/screenSkeletons'
import { useSlideDirection } from '@/components/slideDirection'
import { Button } from '@/components/ui/button'
import { addDays } from '@/lib/dates'
import { buildFridgeSheet, fridgeWeekTitle } from '@/lib/fridgeSheet'
import { loadPlanWeek, type PlanWeek } from '@/lib/planWeek'
import { cn } from '@/lib/utils'
import { printPage, printSupport } from '@/platform/print'
import { planPath, ROUTES } from '@/routes/paths'
import { FridgePaper } from './FridgePaper'
import { FridgeTable } from './FridgeTable'
import { mondayFromParam } from './mondayFromParam'
import { PlanLoadError } from './PlanLoadError'

const OUTDATED_HINT_ID = 'print-outdated-hint'

export function PrintPlanPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [params, setParams] = useSearchParams()
  const monday = mondayFromParam(params.get('semana'))
  const [week, setWeek] = useState<PlanWeek | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloads, setReloads] = useState(0)
  const [printError, setPrintError] = useState<string | null>(null)

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    loadPlanWeek(householdId, monday).then(({ data, error }) => {
      if (ignore) return
      setLoadError(error?.message ?? null)
      if (data) setWeek(data)
    })
    return () => {
      ignore = true
    }
  }, [householdId, monday, reloads])

  const reload = useCallback(() => {
    setLoadError(null)
    setReloads((count) => count + 1)
  }, [])
  // Se reemplaza la entrada: «atrás» vuelve a «Plan», no a la semana anterior de esta pantalla.
  const goToWeek = (target: string) => {
    setLoadError(null)
    setPrintError(null)
    setParams({ semana: target }, { replace: true })
  }

  // Cambiar de semana es pasar de hoja: la nueva entra desde su lado.
  const weekDirection = useSlideDirection(monday)

  if (!householdId) return null
  const sheet = week?.monday === monday ? buildFridgeSheet(week) : null
  const printable = sheet !== null && sheet.days.length > 0
  // Un APK instalado antes de que la app supiera imprimir.
  const outdated = printSupport() === 'outdated'
  const print = async () => {
    setPrintError(null)
    const title = fridgeWeekTitle(monday)
    const { error } = await printPage(`Para la nevera, ${title.charAt(0).toLowerCase()}${title.slice(1)}`)
    if (error) setPrintError(error.message)
  }

  return (
    <>
      {/* Sin hoja (semana sin dieta o cargando) no se oculta: imprimir desde el navegador no daría una página en blanco. */}
      <div className={cn('flex min-h-[calc(100dvh-120px-env(safe-area-inset-bottom))] flex-col', printable && 'print:hidden')}>
        <header className="flex items-center gap-1 pb-2">
          <Button asChild size="icon" variant="ghost" className="-ml-3">
            <Link to={planPath(monday)} aria-label="Volver a Plan">
              <ChevronLeft strokeWidth={1.9} aria-hidden />
            </Link>
          </Button>
          <h1 className="text-display">Para la nevera</h1>
        </header>
        <div className="flex items-center justify-between gap-3 pb-1">
          <p className="text-section text-balance tabular-nums" role="status">
            {fridgeWeekTitle(monday)}
          </p>
          <div className="flex gap-2">
            <Button type="button" size="icon" variant="outline" aria-label="Semana anterior" onClick={() => goToWeek(addDays(monday, -7))}>
              <ChevronLeft strokeWidth={1.9} aria-hidden />
            </Button>
            <Button type="button" size="icon" variant="outline" aria-label="Semana siguiente" onClick={() => goToWeek(addDays(monday, 7))}>
              <ChevronRight strokeWidth={1.9} aria-hidden />
            </Button>
          </div>
        </div>

        {loadError && <PlanLoadError message={loadError} onRetry={reload} />}
        {!sheet ? (
          !loadError && <PrintPlanSkeleton />
        ) : printable ? (
          <div key={monday} className={slideIn(weekDirection)}>
            <p className="pb-3.5 text-[13px] text-muted-foreground">{sheet.dietNames} · lo que dice la dieta para almuerzo y cena</p>
            <FridgeTable days={sheet.days} />
            <p className="px-1 pt-3 text-label font-normal text-muted-foreground">
              Sale lo que dice la dieta, aunque luego cambiéis un plato en «Plan». Al imprimir se ajusta a una hoja A4.
            </p>
          </div>
        ) : (
          <div className="mt-3.5 flex flex-col items-center rounded-card bg-secondary px-5 py-7 text-center">
            <span className="mb-3 grid size-13 place-items-center rounded-control bg-card text-muted-foreground">
              <FileText className="size-5" strokeWidth={1.9} aria-hidden />
            </span>
            <h2 className="pb-1 text-section">Esta semana no tiene dieta</h2>
            <p className="text-[13.5px] text-balance text-muted-foreground">
              No hay nada que imprimir. Cambia de semana o importa la dieta siguiente.
            </p>
            <Button asChild variant="ghost" className="mt-3.5 rounded-inner bg-card text-primary hover:bg-card/80 hover:text-primary dark:hover:bg-card/80">
              <Link to={ROUTES.importDiet}>Importar dieta</Link>
            </Button>
          </div>
        )}

        {/* Encima de la barra de navegación, como el pie de guardar. */}
        <div className="sticky bottom-[calc(6rem+env(safe-area-inset-bottom))] z-10 mt-auto flex flex-col gap-2 pt-4">
          {outdated && (
            <p id={OUTDATED_HINT_ID} className="rounded-inner bg-secondary px-3 py-2 text-center text-body font-[650] text-balance">
              Para imprimir, actualiza la app o ábrela en el navegador del móvil.
            </p>
          )}
          {printError && (
            <p role="alert" className="rounded-inner bg-secondary px-3 py-2 text-center text-body font-[650] text-balance text-destructive">
              {printError}
            </p>
          )}
          <Button
            type="button"
            className="h-13 w-full text-body font-bold shadow-flotante disabled:bg-secondary disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none"
            disabled={!printable || outdated}
            aria-describedby={outdated ? OUTDATED_HINT_ID : undefined}
            onClick={() => void print()}
          >
            <Printer strokeWidth={1.9} aria-hidden />
            Imprimir o guardar en PDF
          </Button>
        </div>
      </div>
      {printable && <FridgePaper monday={monday} sheet={sheet} />}
    </>
  )
}
