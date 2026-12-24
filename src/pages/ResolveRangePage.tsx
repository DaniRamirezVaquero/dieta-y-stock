import { SkeletonFrame, SoftBar } from '@/components/Skeleton'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { addDays, formatDayInline, formatDayRecent, isValidISODate, todayInMadrid } from '@/lib/dates'
import { resolveMeals } from '@/lib/mealLogs'
import { RANGE_ERROR_TEXT, rangeDates, rangeMeals, type RangeStatus } from '@/lib/mealRange'
import { loadRange, type RangeLoad } from '@/lib/mealRangeLoad'
import { useAppNow } from './today/useAppNow'
import {
  FOR_ME,
  pendingPath,
  RANGE_FROM_PARAM,
  RANGE_TO_PARAM,
  RANGE_WHO_PARAM,
  scopeFrom,
} from '@/routes/paths'

const STATUS_OPTIONS: ReadonlyArray<{ value: RangeStatus; label: string }> = [
  { value: 'away', label: 'Fuera' },
  { value: 'skipped', label: 'Saltadas' },
  { value: 'unrecorded', label: 'Sin registrar' },
]
const STATUS_HINT: Record<RangeStatus, string> = {
  away: 'Fuera: cuenta lo planificado.',
  skipped: 'Saltadas: no comisteis; cuenta 0 kcal.',
  unrecorded: 'Sin registrar: no sabéis qué comisteis; no cuenta.',
}
// [una, varias] para el botón y para el aviso al volver a Pendientes.
const STATUS_WORD: Record<RangeStatus, readonly [string, string]> = {
  away: ['fuera', 'fuera'],
  skipped: ['saltada', 'saltadas'],
  unrecorded: ['sin registrar', 'sin registrar'],
}
const LOAD_FAILED_TEXT = 'No se han podido cargar las comidas de esas fechas.'
const DEFAULT_DAYS_BACK = 7

type Loaded = { key: string; data: RangeLoad | null; failed: boolean }

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

// «del 14 al 20 nov» (mismo mes), «del 28 oct al 3 nov» o «del 2 nov» (un solo día).
function rangeText(from: string, to: string, today: string): string {
  if (from === to) return `del ${formatDayRecent(from, today)}`
  const start = from.slice(0, 7) === to.slice(0, 7) ? String(Number(from.slice(8))) : formatDayRecent(from, today)
  return `del ${start} al ${formatDayRecent(to, today)}`
}

function summaryText(count: number, already: number, dates: string[], today: string): string {
  const confirmed = already > 0 ? `${already} ya ${already === 1 ? 'estaba confirmada' : 'estaban confirmadas'}` : null
  if (count === 0) return confirmed ? `0 comidas · ${confirmed}` : 'No hay comidas por marcar en esas fechas.'
  const span = rangeText(dates[0], dates[dates.length - 1], today)
  const length = dates.length > 1 ? ` (${dates.length} días)` : ''
  return [`${plural(count, 'comida', 'comidas')} ${span}${length}`, confirmed].filter(Boolean).join(' · ')
}

const validDate = (value: string | null): string | null => (value && isValidISODate(value) ? value : null)

export function ResolveRangePage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const today = todayInMadrid(useAppNow())
  const userId = auth.status === 'signedIn' ? auth.session.user.id : null
  const back = pendingPath(scopeFrom(params))
  // Desde «Mi día» se empieza marcando solo lo de quien mira.
  const onlyMe = params.get(RANGE_WHO_PARAM) === FOR_ME

  const [from, setFrom] = useState(() => validDate(params.get(RANGE_FROM_PARAM)) ?? addDays(today, -DEFAULT_DAYS_BACK))
  const [to, setTo] = useState(() => validDate(params.get(RANGE_TO_PARAM)) ?? addDays(today, -1))
  const [status, setStatus] = useState<RangeStatus>('away')
  // Lo marcado o desmarcado a mano en «Quién».
  const [picks, setPicks] = useState<Record<string, boolean>>({})
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const savingRef = useRef(false)

  const range = useMemo(() => rangeDates(from, to, { max: today }), [from, to, today])
  const dates = 'dates' in range ? range.dates : null
  const rangeError = 'error' in range ? RANGE_ERROR_TEXT[range.error] : null
  const key = dates ? `${dates[0]}|${dates.length}` : ''

  useEffect(() => {
    if (!householdId || !dates) return
    let cancelled = false
    loadRange(householdId, dates)
      .then((result) => {
        if (!cancelled) setLoaded({ key, data: result.data, failed: result.error !== null })
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key, data: null, failed: true })
      })
    return () => {
      cancelled = true
    }
  }, [householdId, dates, key, attempt])

  const retry = () => {
    setLoaded(null)
    setAttempt((value) => value + 1)
  }

  const current = loaded?.key === key ? loaded : null
  const people = current?.data?.views[0]?.view.people ?? []
  const ids = people.map((person) => person.member.userId)
  const mineOnly = onlyMe && userId !== null && ids.includes(userId)
  const isChosen = (id: string) => picks[id] ?? (!mineOnly || id === userId)
  const chosen = ids.filter(isChosen)
  const summary = current?.data ? rangeMeals(current.data.views, current.data.confirmations, status, chosen) : null

  const loading = dates !== null && current === null
  const count = summary?.meals.length ?? 0
  let statusText = ''
  if (dates === null) statusText = ''
  else if (current?.failed) statusText = LOAD_FAILED_TEXT
  else if (summary) statusText = summaryText(count, summary.already, dates, today)
  const noPeople = people.length > 0 && chosen.length === 0

  const save = async () => {
    if (savingRef.current || !householdId || !summary || count === 0) return
    savingRef.current = true
    setSaving(true)
    setError(null)
    const result = await resolveMeals(householdId, summary.meals)
    savingRef.current = false
    setSaving(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    const done = result.data.resolved
    const marked = done === 1 ? 'marcada' : 'marcadas'
    const notice = `${plural(done, 'comida', 'comidas')} ${marked} como ${STATUS_WORD[status][done === 1 ? 0 : 1]}.`
    navigate(back, { state: { notice } })
  }

  return (
    <>
      <BackLink to={back} label="Pendientes" />
      <PageHeader title={dates && dates.length === 1 ? `Resolver el ${formatDayInline(dates[0])}` : 'Resolver varios días'} />
      <Card>
        <div className="grid grid-cols-1 gap-2">
          <Field label="Desde" type="date" max={today} value={from} onChange={(event) => setFrom(event.target.value)} />
          <Field label="Hasta" type="date" min={from || undefined} max={today} value={to} onChange={(event) => setTo(event.target.value)} />
        </div>
        <Segmented label="¿Qué pasó?" showLabel options={STATUS_OPTIONS} value={status} onChange={setStatus} />
        <p className="text-body text-muted-foreground">{STATUS_HINT[status]}</p>
        <p className="text-body text-muted-foreground">No cambia el stock.</p>
        {people.length > 1 && (
          <fieldset className="flex flex-col">
            <legend className="text-label">Quién</legend>
            {people.map((person) => (
              <CheckboxRow
                key={person.member.userId}
                label={person.member.displayName}
                checked={isChosen(person.member.userId)}
                onChange={(checked) => setPicks((current) => ({ ...current, [person.member.userId]: checked }))}
              />
            ))}
          </fieldset>
        )}
        <p role="status" className="text-body tabular-nums">
          {statusText}
        </p>
        {loading && (
          <SkeletonFrame variant="resolve-range">
            <SoftBar className="h-[22px] w-2/3" />
          </SkeletonFrame>
        )}
        {current?.failed && (
          <Button type="button" variant="outline" onClick={retry}>
            Reintentar
          </Button>
        )}
        {noPeople && <p className="text-body text-muted-foreground">Elige al menos a una persona.</p>}
        <p role="alert" className="text-body text-destructive empty:hidden">
          {rangeError ?? error}
        </p>
        <Button type="button" disabled={count === 0 || saving || loading} onClick={() => void save()}>
          {count > 0
            ? `Marcar ${plural(count, 'comida', 'comidas')} como ${STATUS_WORD[status][count === 1 ? 0 : 1]}`
            : 'Marcar comidas'}
        </Button>
      </Card>
    </>
  )
}
