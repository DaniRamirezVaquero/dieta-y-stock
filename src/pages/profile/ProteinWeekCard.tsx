import { ProteinWeekSkeleton } from '@/components/screenSkeletons'
import { Check, ChevronRight, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Card, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { addDays, todayISO } from '@/lib/dates'
import type { Profile } from '@/lib/profiles'
import { PROTEIN_WEEK_DAYS, proteinWeek, type ProteinWeek } from '@/lib/proteinWeek'
import { fetchShakeDays, loadProteinWeekData } from '@/lib/proteinWeekData'
import type { DailyTarget } from '@/lib/targets'
import { progressPath } from '@/routes/paths'
import { cn } from '@/lib/utils'

type State =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; week: ProteinWeek; shakesKnown: boolean }

async function loadWeek(householdId: string, userId: string, shakeFoodId: string | null): Promise<State> {
  const today = todayISO()
  const data = await loadProteinWeekData(householdId, userId, today)
  if (data.error) return { status: 'failed' }
  // Si falla lo del stock, la tarjeta sale sin el número de batidos.
  const shakes = shakeFoodId
    ? await fetchShakeDays(householdId, userId, shakeFoodId, addDays(today, -PROTEIN_WEEK_DAYS), addDays(today, -1))
    : null
  const week = proteinWeek({ ...data.data, shakeDays: shakes?.data ?? [], userId, shakeFoodId, today })
  return { status: 'ready', week, shakesKnown: shakes === null || shakes.error === null }
}

type Props = { householdId: string; profile: Profile; target: DailyTarget }

// «Proteína · últimos 7 días»: la media de los días con todas las comidas registradas (fase 36 B).
export function ProteinWeekCard({ householdId, profile, target }: Props) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const { userId, shakeFoodId } = profile

  useEffect(() => {
    let active = true
    void loadWeek(householdId, userId, shakeFoodId).then((next) => {
      if (active) setState(next)
    })
    return () => {
      active = false
    }
  }, [householdId, userId, shakeFoodId, attempt])

  function retry() {
    setState({ status: 'loading' })
    setAttempt((current) => current + 1)
  }

  return (
    <Card aria-busy={state.status === 'loading'}>
      <CardTitle>Proteína · últimos {PROTEIN_WEEK_DAYS} días</CardTitle>
      {state.status === 'loading' && <ProteinWeekSkeleton />}
      {state.status === 'failed' && (
        <>
          <p role="alert" className="text-body text-destructive">
            No se ha podido calcular la media de la semana.
          </p>
          <Button type="button" variant="outline" onClick={retry}>
            Reintentar
          </Button>
        </>
      )}
      {state.status === 'ready' && <WeekBody week={state.week} shakesKnown={state.shakesKnown} target={target} />}
      <Link
        to={progressPath(userId, 'comida')}
        className="-mb-1 flex min-h-11 items-center justify-between gap-2 rounded-control text-body font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        Ver semana y mes en Progreso
        <ChevronRight className="size-5 shrink-0" strokeWidth={1.9} aria-hidden />
      </Link>
    </Card>
  )
}

// El estado de la media frente al mínimo: con texto e icono, nunca solo color.
function MinBadge({ met }: { met: boolean }) {
  if (met) {
    return (
      <Badge className="bg-primary/15 text-primary">
        <Check strokeWidth={2.2} aria-hidden />
        Cumple
      </Badge>
    )
  }
  return (
    <Badge variant="warning">
      <TriangleAlert strokeWidth={1.9} aria-hidden />
      Por debajo del mínimo
    </Badge>
  )
}

function Figure({ label, value, unit }: { label: string; value: number; unit?: string }) {
  return (
    <div className="px-2.5 first:pl-0">
      <dt className="text-label text-muted-foreground">{label}</dt>
      <dd className="text-quantity">
        {value}
        {unit && <small className="text-xs font-semibold tracking-normal text-muted-foreground"> {unit}</small>}
      </dd>
    </div>
  )
}

function WeekBody({ week, shakesKnown, target }: { week: ProteinWeek; shakesKnown: boolean; target: DailyTarget }) {
  if (week.averageG === null) {
    return <p className="text-body text-muted-foreground">Aún no hay días completos en la última semana.</p>
  }
  // Se compara la cifra que se lee: con «125 g de media» y mínimo 125 no puede decir «por debajo».
  const average = Math.round(week.averageG)
  return (
    <div className="flex flex-col gap-3 tabular-nums">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <p className="text-[44px] leading-none font-extrabold tracking-[-0.03em]">
          {average}
          <small className="text-[18px] font-[650] tracking-normal text-muted-foreground"> g de media</small>
        </p>
        <MinBadge met={average >= target.proteinMinG} />
      </div>
      <dl className={cn('grid divide-x divide-border', shakesKnown ? 'grid-cols-3' : 'grid-cols-2')}>
        <Figure label="Objetivo" value={target.proteinG} unit="g" />
        <Figure label="Mínimo" value={target.proteinMinG} unit="g" />
        {shakesKnown && <Figure label="Batidos" value={week.shakes} />}
      </dl>
      <p className="text-xs text-muted-foreground">
        En {week.days} de {PROTEIN_WEEK_DAYS} días con todas las comidas registradas.
      </p>
    </div>
  )
}
