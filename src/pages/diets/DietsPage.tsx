import { ChevronRight, ClipboardList, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { useDataVersion } from '@/lib/useDataVersion'
import { BackLink } from '@/components/BackLink'
import { DietsSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { formatDay, todayISO } from '@/lib/dates'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { dietTimeline, fetchDiets, rotationWeekOn, type DietSummary, type TimelineEntry } from '@/lib/diets'
import { ROUTES, dietPath } from '@/routes/paths'

function describe(entry: TimelineEntry, today: string): string {
  const { diet, status, endsOn } = entry
  if (status === 'upcoming') return `Empieza el ${formatDay(diet.startsOn)}`
  if (status === 'past') return `${formatDay(diet.startsOn)} – ${endsOn ? formatDay(endsOn) : ''}`
  const since = `Desde ${formatDay(diet.startsOn)} (${MEAL_LABEL[diet.firstMeal].toLowerCase()})`
  return diet.rotationWeeks > 1 ? `${since} · semana ${rotationWeekOn(diet, today)} de ${diet.rotationWeeks}` : since
}

function DietRow({ entry, today }: { entry: TimelineEntry; today: string }) {
  return (
    <li>
      <Card className="p-0">
        <Link
          to={dietPath(entry.diet.id)}
          className="flex min-h-11 items-center gap-3 rounded-card p-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex items-start justify-between gap-2">
              <span className="text-section">{entry.diet.name}</span>
              {entry.status === 'current' && <Badge className="bg-primary text-primary-foreground">Vigente</Badge>}
              {entry.status === 'upcoming' && <Badge>Próxima</Badge>}
            </span>
            <span className="text-label text-muted-foreground tabular-nums">{describe(entry, today)}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
        </Link>
      </Card>
    </li>
  )
}

export function DietsPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [diets, setDiets] = useState<DietSummary[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const version = useDataVersion()

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    fetchDiets(householdId).then(({ data }) => {
      if (ignore) return
      setFailed(data === null)
      if (data) setDiets(data)
    })
    return () => {
      ignore = true
    }
  }, [householdId, attempt, version])

  if (!householdId) return null

  const today = todayISO()
  const timeline = dietTimeline(diets ?? [], today)
  const active = timeline.filter((entry) => entry.status !== 'past')
  const past = timeline.filter((entry) => entry.status === 'past')

  return (
    <>
      <BackLink to={ROUTES.more} label="Más" />
      <PageHeader
        title="Dietas"
        subtitle={diets && diets.length > 0 ? (diets.length === 1 ? '1 dieta' : `${diets.length} dietas`) : undefined}
        action={
          <Button asChild variant="outline">
            <Link to={ROUTES.importDiet}>
              <Plus strokeWidth={1.9} aria-hidden />
              Importar dieta
            </Link>
          </Button>
        }
      />
      {!diets && !failed && <DietsSkeleton />}
      {failed && (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="text-body text-destructive">
            No hemos podido cargar las dietas. Vuelve a intentarlo en un momento.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setFailed(false)
              setAttempt((current) => current + 1)
            }}
          >
            Reintentar
          </Button>
        </div>
      )}
      {diets && diets.length === 0 && (
        <Card>
          <ClipboardList className="size-8 text-muted-foreground" strokeWidth={1.7} aria-hidden />
          <CardTitle>Aún no tienes dietas</CardTitle>
          <CardDescription>Importa la de tu nutricionista: tarda unos minutos.</CardDescription>
          <Button asChild>
            <Link to={ROUTES.importDiet}>Importar dieta</Link>
          </Button>
        </Card>
      )}
      {diets && diets.length > 0 && (
        <div className="flex flex-col gap-3">
          {active.length > 0 && (
            <ul className="flex flex-col gap-2">
              {active.map((entry) => (
                <DietRow key={entry.diet.id} entry={entry} today={today} />
              ))}
            </ul>
          )}
          {past.length > 0 && (
            <>
              <h2 className="pt-3 text-section">Anteriores</h2>
              <ul className="flex flex-col gap-2">
                {past.map((entry) => (
                  <DietRow key={entry.diet.id} entry={entry} today={today} />
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </>
  )
}
