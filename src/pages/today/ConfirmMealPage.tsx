import { useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { PageHeader } from '@/components/PageHeader'
import { MealFormSkeleton } from '@/components/screenSkeletons'
import { Button } from '@/components/ui/button'
import { recordedEntry } from '@/lib/dayMenu'
import { dayClock, formatDayInline, isValidISODate, todayISO } from '@/lib/dates'
import { MEAL_LABEL, MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { shakeLogged } from '@/lib/mealAdditionsView'
import type { MealTimes } from '@/lib/mealSchedule'
import { CONFIRM_MAX_DAYS_BACK, confirmFromTime, isConfirmable, needsConfirmation } from '@/lib/pendingMeals'
import { EDIT_PARAM, FOR_ME, FOR_PARAM, ROUTES, SHAKE_PARAM, todayPath, type DayScope } from '@/routes/paths'
import { ConfirmMealForm } from './ConfirmMealForm'
import { useAppNow, useDayCutoff } from './useAppNow'
import { isDropped } from './compensationView'
import { useBatch } from './useBatch'
import { useDayPortions, type DayState } from './useDayPortions'
import { useMealTimes } from './useMealTimes'

const LOAD_FAILED = 'No se ha podido cargar la comida. Inténtalo de nuevo.'
const NOT_YET = 'Esta comida no se puede confirmar todavía.'
const ALREADY = 'Esta comida ya está confirmada.'
const ALREADY_MINE = 'Ya has confirmado lo tuyo de esta comida.'
const alreadyOf = (name: string) => `Lo de ${name} ya está confirmado.`
const TOO_OLD = `Ya ha pasado el plazo para confirmarla (${CONFIRM_MAX_DAYS_BACK} días).`

// Por qué no se puede confirmar: aún no es la hora, ya pasó el plazo, o esa comida no se confirma.
function notYetText(date: string, meal: MealType, confirmable: boolean, today: string, times: MealTimes): string {
  if (!confirmable) return NOT_YET
  if (date < today) return TOO_OLD
  return date === today
    ? `Podrás confirmarla desde las ${confirmFromTime(meal, date, times)}.`
    : `Podrás confirmarla el ${formatDayInline(date)} desde las ${confirmFromTime(meal, date, times)}.`
}

type Ready = Extract<DayState, { status: 'ready' }>
type ContentProps = { householdId: string; userId: string | null; day: Ready; date: string; meal: MealType }

function ConfirmMealContent({ householdId, userId, day, date, meal }: ContentProps) {
  const [params] = useSearchParams()
  const [attempt, setAttempt] = useState(0)
  // El aviso de «alguien confirmó antes»: vive aquí porque el formulario empieza de nuevo con lo que ha llegado.
  const [stale, setStale] = useState<string | null>(null)
  const cutoff = useDayCutoff()
  const [now] = useState(() => dayClock(new Date(), cutoff))
  const batch = useBatch(householdId, day, date, meal, attempt)
  // Confirma quien tiene el móvil: se abre a su hora, la que «Hoy» le pinta.
  const { times, loaded: timesLoaded } = useMealTimes(householdId, userId)
  // ?para=: se pregunta solo por esa persona («yo» = quien mira). Sin él, o si no es de la casa, por todas.
  const para = params.get(FOR_PARAM)
  const target = day.people.find((item) => item.member.userId === (para === FOR_ME ? userId : para))
  const mine = target !== undefined && target.member.userId === userId
  // Se vuelve a «Hoy» con la vista desde la que se vino: con ?para=yo, «Mi día».
  const scope: DayScope = para === FOR_ME || day.people.length < 2 ? 'mine' : 'house'
  const back = todayPath(date, todayISO(now), undefined, scope)
  const planned = day.menu.find((candidate) => candidate.meal === meal)

  const allLogs = day.confirmations.find((item) => item.date === date && item.meal === meal)?.logs ?? []
  const forShake = params.get(SHAKE_PARAM) === '1'
  // Un aviso puede tocarse tarde: con el batido ya marcado ese día, no se vuelve a contar.
  const takeShake =
    forShake && !(target && shakeLogged(target, day.confirmations.filter((item) => item.date === date)))
  // Con ?editar=1 (o ?batido=1: la comida pudo apuntarse sola después de mandar el aviso) y registro real de esa persona,
  // se edita: el formulario parte de su registro y el resto de los demás.
  const wantsEdit = params.get(EDIT_PARAM) === '1' || forShake
  const editing = wantsEdit && target ? allLogs.find((log) => log.userId === target.member.userId && !log.auto) : undefined
  const confirmed = editing ? allLogs.filter((log) => log !== editing) : allLogs
  // Issue 302: lo apuntado de un día que ya no cubre ninguna dieta se sigue pudiendo corregir.
  const entry = planned ?? (editing && editing.status !== 'free' ? recordedEntry(date, meal) : undefined)
  const asked = target && day.people.length > 1 ? [target] : day.people
  if (asked.every((person) => confirmed.some((log) => log.userId === person.member.userId))) {
    const done = asked.length < day.people.length ? (mine ? ALREADY_MINE : alreadyOf(asked[0].member.displayName)) : ALREADY
    return (
      <>
        <BackLink to={back} label="Hoy" />
        <p className="text-body text-muted-foreground">{done}</p>
        <Button asChild variant="outline" className="self-start">
          <Link to={back}>Volver a Hoy</Link>
        </Button>
      </>
    )
  }
  // Los avisos llegan a la hora de cada persona, que puede ser antes de la hora por defecto: hoy no se hace esperar a
  // quien viene a marcar el batido o a cambiar lo ya apuntado.
  const onTime = isConfirmable(date, meal, now, times) || (date === todayISO(now) && (forShake || editing !== undefined))
  if (!timesLoaded) {
    return (
      <>
        <BackLink to={back} label="Hoy" />
        <MealFormSkeleton />
      </>
    )
  }
  if (!entry || !needsConfirmation(entry) || !onTime) {
    return (
      <>
        <BackLink to={back} label="Hoy" />
        <PageHeader title={entry?.option?.name ?? MEAL_LABEL[meal]} subtitle={`${MEAL_LABEL[meal]} · ${formatDayInline(date)}`} />
        <p className="text-body text-muted-foreground">{notYetText(date, meal, entry !== undefined && needsConfirmation(entry), todayISO(now), times)}</p>
      </>
    )
  }
  if (batch.status === 'loading') {
    return (
      <>
        <BackLink to={back} label="Hoy" />
        <MealFormSkeleton />
      </>
    )
  }
  if (batch.status === 'failed') {
    return (
      <>
        <BackLink to={back} label="Hoy" />
        <p role="alert" className="text-body text-destructive">
          {LOAD_FAILED}
        </p>
        <Button type="button" variant="outline" className="self-start" onClick={() => setAttempt((n) => n + 1)}>
          Reintentar
        </Button>
      </>
    )
  }
  const reload = (message: string) => {
    setStale(message)
    day.reload()
  }
  const como = params.get('como')
  // La merienda quitada para aligerar (issue 108): confirmarla no apunta nada de ella.
  const dropped = asked.filter((person) => isDropped(person, meal) && !confirmed.some((log) => log.userId === person.member.userId))
  return (
    <>
      {stale && (
        <p role="alert" className="text-body text-destructive">
          {stale}
        </p>
      )}
      {dropped.map(({ member }) => (
        <p key={member.userId} className="rounded-card bg-secondary p-3 text-body">
          {member.userId === userId
            ? 'Hoy la quitaste para aligerar: de ella no se apunta ni se descuenta nada. Si la has comido, vuelve a lo normal en Hoy.'
            : `${member.displayName} la quitó hoy para aligerar: de su parte no se apunta ni se descuenta nada.`}
        </p>
      ))}
      <ConfirmMealForm
        // Con alguien más confirmado, el formulario empieza de nuevo con quien falta.
        key={`${editing?.userId ?? ''}|${confirmed.map((log) => log.userId).join('|')}`}
        householdId={householdId}
        day={day}
        entry={entry}
        date={date}
        batch={batch.batch}
        startAs={como === 'fuera' ? 'away' : como === 'otra' ? 'other' : como === 'plan' ? 'eaten' : null}
        editing={editing}
        takeShake={takeShake}
        confirmed={confirmed}
        only={target?.member.userId ?? null}
        mine={mine}
        back={back}
        onStale={reload}
        onExcluded={day.reload}
      />
    </>
  )
}

export function ConfirmMealPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const userId = auth.status === 'signedIn' ? auth.session.user.id : null
  const [params] = useSearchParams()
  const { date = '', meal = '' } = useParams()
  const valid = isValidISODate(date) && MEAL_ORDER.some((candidate) => candidate === meal)
  const day = useDayPortions(valid ? householdId : null, date)
  const today = todayISO(useAppNow())

  if (!valid) return <Navigate to={ROUTES.today} replace />
  if (day.status === 'loading' || !householdId) {
    return (
      <>
        <BackLink
          to={todayPath(date, today, undefined, params.get(FOR_PARAM) === FOR_ME ? 'mine' : 'house')}
          label="Hoy"
        />
        <MealFormSkeleton />
      </>
    )
  }
  if (day.status === 'failed') {
    return (
      <>
        {/* Sin el día no se sabe cuántos son: la vista sale solo de ?para=. */}
        <BackLink
          to={todayPath(date, today, undefined, params.get(FOR_PARAM) === FOR_ME ? 'mine' : 'house')}
          label="Hoy"
        />
        <p role="alert" className="text-body text-destructive">
          {LOAD_FAILED}
        </p>
        <Button type="button" variant="outline" className="self-start" onClick={day.reload}>
          Reintentar
        </Button>
      </>
    )
  }
  return <ConfirmMealContent householdId={householdId} userId={userId} day={day} date={date} meal={meal as MealType} />
}
