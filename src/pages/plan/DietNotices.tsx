import { CalendarClock, ChevronRight, Plus, X } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import type { DietSummary } from '@/lib/diets'
import { cycleEnd, latestDiet, type CurrentDiet } from '@/lib/planDiet'
import { dietPath, ROUTES } from '@/routes/paths'
import { dayMonthText, daysLeftText, weekdayDayMonthText } from './planText'

// Bajo el título: la dieta del día que se ve, que se abre.
// `repeating`: acabó su vuelta y el aviso está cerrado; es lo único que queda de él.
export function DietLine({ current, label, repeating }: { current: CurrentDiet; label: string; repeating?: boolean }) {
  return (
    <Link
      to={dietPath(current.diet.id)}
      className="-mt-3.5 mb-0.5 flex min-h-11 items-center gap-1.5 text-notice text-muted-foreground tabular-nums"
    >
      <span className="min-w-0">
        <b className="font-[650] text-foreground">{label}</b>, semana {current.week}
        {!current.over && `, hasta el ${dayMonthText(current.endsOn)}`}
        {repeating && ' · repitiéndose'}
      </span>
      <ChevronRight className="size-4.5 shrink-0" strokeWidth={1.9} aria-hidden />
    </Link>
  )
}

function ImportButton() {
  return (
    <Button asChild className="w-full">
      <Link to={ROUTES.importDiet}>
        <Plus strokeWidth={1.9} aria-hidden />
        Importar dieta
      </Link>
    </Button>
  )
}

// La dieta está a punto de acabar (o ya acabó su vuelta) y no hay otra importada.
export function DietEndingCard({ current, onDismiss }: { current: CurrentDiet; onDismiss: () => void }) {
  const day = weekdayDayMonthText(current.endsOn)
  return (
    <Card className="mb-3">
      <div className="flex items-start gap-2.5">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
          <CalendarClock className="size-5" strokeWidth={1.9} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-0.5">
          <p className="text-body font-[650]">
            La dieta {current.over ? 'acabó' : 'acaba'} el {day}
          </p>
          <p className="text-label font-normal text-muted-foreground">
            {current.daysLeft === null ? 'Sigue repitiéndose.' : daysLeftText(current.daysLeft)} Importa la nueva para
            planificar y comprar la semana que viene.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-mt-1 -mr-2 shrink-0 text-muted-foreground"
          aria-label="Cerrar aviso"
          onClick={onDismiss}
        >
          <X strokeWidth={1.9} aria-hidden />
        </Button>
      </div>
      <ImportButton />
    </Card>
  )
}

// La semana que se ve no tiene comidas.
export function NoDietWeekCard({ diets, monday }: { diets: DietSummary[]; monday: string }) {
  const latest = latestDiet(diets)
  let lead = 'Importa la dieta'
  if (latest) {
    const end = cycleEnd(latest, latest.startsOn)
    const first = [...diets].sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0]
    if (end < monday) lead = `La última acabó el ${weekdayDayMonthText(end)}. Importa la nueva`
    else if (first.startsOn > monday) lead = `La primera empieza el ${weekdayDayMonthText(first.startsOn)}. Importa otra`
    else lead = 'Importa la nueva'
  }
  return (
    <Card>
      <CardTitle>No hay dieta para esta semana</CardTitle>
      <CardDescription>{lead} para saber qué toca y qué comprar.</CardDescription>
      <div className="flex flex-col gap-2">
        <ImportButton />
        {latest && (
          <Button asChild variant="outline" className="w-full">
            <Link to={dietPath(latest.id)}>Ver la última dieta</Link>
          </Button>
        )}
      </div>
    </Card>
  )
}
