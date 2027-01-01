import { CalendarRange, ChevronRight, CircleCheck, Flame } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { Fold } from '@/components/Fold'
import { useLeaving } from '@/components/useLeaving'
import { FloatingNotice } from '@/components/FloatingNotice'
import { Notice } from '@/components/Notice'
import { PendingMealsSkeleton, PendingSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { PersonDot } from '@/components/PersonDot'
import { useSettled } from '@/components/useSettled'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { addDays, formatDayLong, todayISO } from '@/lib/dates'
import { compensationState } from '@/lib/compensationState'
import { formatDecimal } from '@/lib/decimal'
import { shownWarnings } from '@/lib/shownWarnings'
import { withAutoAway } from '@/lib/mealAutoAway'
import { MEAL_LABEL, MEAL_ORDER } from '@/lib/dietLabels'
import { thawKey } from '@/lib/thawReminders'
import { missingDetail, missingListPath, type MissingItem } from '@/lib/missingShopping'
import { pendingOf, type PendingMeal } from '@/lib/pendingMeals'
import { staleFoods } from '@/lib/presenceAge'
import { putBack } from '@/lib/stockPutBack'
import { DAY_LOAD_FAILED } from '@/lib/today'
import { THAWED_PARAM, resolveRangePath, todayPath, type DayScope } from '@/routes/paths'
import { PresenceReview } from './today/PresenceReview'
import { DayWarnings } from './today/DayWarnings'
import { ScopeSwitch } from './today/ScopeSwitch'
import { ScrapSection } from './today/ScrapSection'
import { ThawNotice } from './today/ThawNotice'
import type { ThawMovedRow } from './today/ThawRow'
import { useDayPortions, type DayPerson } from './today/useDayPortions'
import { scopedPeople, useDayScope } from './today/useDayScope'
import { useMealTimes } from './today/useMealTimes'
import { useMissingShopping } from './today/useMissingShopping'
import { useReservedStock } from './today/useReservedStock'
import { useScrapAnswers } from './today/useScrapAnswers'
import { useStockScraps } from './today/useStockScraps'
import { useAppNow } from './today/useAppNow'
import { usePendingMeals, type PendingMealsState } from './today/usePendingMeals'
import { useThawDone } from './today/useThawDone'
import { useThawReminders } from './today/useThawReminders'

const PENDING_FAILED = 'No se han podido cargar las comidas pendientes.'
const MISSING_UNCHECKED = 'No se ha podido comprobar lo que falta comprar.'
const THAW_UNCHECKED = 'No se ha podido comprobar qué hay que descongelar.'
const BOTH_UNCHECKED = 'No se ha podido comprobar qué hay que descongelar ni lo que falta comprar.'
const SCRAPS_UNCHECKED = 'No se han podido comprobar los restos por revisar.'
// Al llegar a una sección desde un aviso de «Hoy», su título no queda pegado al borde.
const SECTION_CLASS = 'scroll-mt-(--notice-top) text-section'

const dayName = (date: string, today: string) => (date === addDays(today, -1) ? 'Ayer' : formatDayLong(date))

const newestFirst = (a: PendingMeal, b: PendingMeal) =>
  b.date.localeCompare(a.date) || MEAL_ORDER.indexOf(b.meal) - MEAL_ORDER.indexOf(a.meal)

type RowProps = {
  item: PendingMeal
  today: string
  scope: DayScope
  // En «Casa», quiénes pueden faltar: la fila dice a quién le falta.
  people: DayPerson[]
}

function MealRow({ item, today, scope, people }: RowProps) {
  const missing = people.filter((person) => item.userIds.includes(person.member.userId))
  return (
    <li className="border-t border-border first:border-t-0">
      <Link
        to={todayPath(item.date, today, item.meal, scope)}
        className="flex min-h-12 items-center justify-between gap-2 rounded-inner py-1.5 text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span>
            {MEAL_LABEL[item.meal]}
            <span className="sr-only"> de {dayName(item.date, today).toLowerCase()}</span>
          </span>
          {missing.length > 0 && (
            <span className="flex flex-wrap items-center gap-x-2 text-label font-normal text-muted-foreground">
              {missing.length === 1 ? 'Falta' : 'Faltan'}
              {missing.map(({ member, person }, index) => (
                <Fragment key={member.userId}>
                  {index > 0 && <span className="sr-only">y</span>}
                  <PersonDot name={member.displayName} person={person} />
                </Fragment>
              ))}
            </span>
          )}
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      </Link>
    </li>
  )
}

// Las comidas por confirmar, agrupadas por día (el más reciente primero).
function groupByDay(meals: PendingMeal[]): Array<{ date: string; meals: PendingMeal[] }> {
  const groups: Array<{ date: string; meals: PendingMeal[] }> = []
  for (const item of [...meals].sort(newestFirst)) {
    const last = groups.at(-1)
    if (last?.date === item.date) last.meals.push(item)
    else groups.push({ date: item.date, meals: [item] })
  }
  return groups
}

type SectionProps = Omit<RowProps, 'item'> & {
  state: PendingMealsState
  // En «Mi día», quien mira; null = las de la casa.
  userId: string | null
  // Hay algo más en la pantalla: sin comidas mías, la sección lo dice en vez de desaparecer.
  sayWhenDone: boolean
}

function MealsSection({ state, userId, sayWhenDone, ...row }: SectionProps) {
  const { today } = row
  if (state.status === 'loading') return <PendingMealsSkeleton />
  if (state.status === 'failed') {
    return (
      <section className="flex flex-col items-start gap-2">
        <p role="alert" className="text-body text-destructive">
          {PENDING_FAILED}
        </p>
        <Button type="button" variant="outline" onClick={state.reload}>
          Reintentar
        </Button>
      </section>
    )
  }
  const meals = pendingOf(state.meals, userId)
  const onlyOthers = meals.length === 0 && state.meals.length > 0
  if (meals.length === 0 && !(onlyOthers && sayWhenDone)) return null
  return (
    <section className="flex flex-col gap-3" aria-labelledby="pending-meals">
      <h2 id="pending-meals" className={SECTION_CLASS}>
        Por confirmar
      </h2>
      {onlyOthers && <p className="text-body text-muted-foreground">No te falta ninguna comida por confirmar.</p>}
      {groupByDay(meals).map((group) => (
        <div key={group.date} className="flex flex-col gap-1.5">
          <h3 className="text-label text-muted-foreground">{dayName(group.date, today)}</h3>
          <Card className="gap-0 py-1">
            <ul className="flex flex-col">
              {group.meals.map((item) => (
                <MealRow key={item.meal} item={item} {...row} />
              ))}
            </ul>
          </Card>
        </div>
      ))}
    </section>
  )
}

// El detalle de lo que falta comprar (en «Hoy» solo va el número): qué es, para qué comida y cuánto hay, con las
// mismas palabras que la notificación. Debajo, la lista de la compra para marcarlo comprado.
function MissingSection({ todayItems, tomorrowItems, date }: { todayItems: MissingItem[]; tomorrowItems: MissingItem[]; date: string }) {
  const group = (label: string, items: MissingItem[]) =>
    items.length === 0 ? null : (
      <div className="flex flex-col gap-1.5">
        <h3 className="text-label text-muted-foreground">{label}</h3>
        <Card className="gap-0 py-1">
          <ul className="flex flex-col">
            {items.map((item) => (
              <li
                key={`${label}-${item.name}-${item.meal}`}
                className="flex min-h-12 items-center justify-between gap-2 border-t border-border py-1.5 text-body first:border-t-0"
              >
                <span className="min-w-0">{missingDetail(item)}</span>
                <span className="shrink-0 text-label text-muted-foreground">{MEAL_LABEL[item.meal]}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    )
  return (
    <section className="flex flex-col gap-3" aria-labelledby="pending-missing">
      <h2 id="pending-missing" className="text-section">
        Falta comprar
      </h2>
      {group('Para hoy', todayItems)}
      {group('Para mañana', tomorrowItems)}
      <Button asChild variant="outline">
        <Link to={missingListPath({ today: todayItems, tomorrow: tomorrowItems }, date)}>Ver la lista de la compra</Link>
      </Button>
    </section>
  )
}

export function PendingPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? (auth.membership?.householdId ?? null) : null
  const userId = auth.status === 'signedIn' ? auth.session.user.id : null
  const now = useAppNow()
  const today = todayISO(now)
  const day = useReservedStock(useDayPortions(householdId, today), householdId, userId, today)
  const { times: mealTimes, loaded: mealTimesLoaded } = useMealTimes(householdId, userId)
  const {
    reminders: thaw,
    loaded: thawLoaded,
    failed: thawFailed,
    retry: retryThaw,
  } = useThawReminders({
    householdId,
    userId,
    today,
    now,
    view: day.status === 'ready' ? day : null,
    mealTimes: mealTimesLoaded ? mealTimes : null,
  })
  // Región siempre montada: el aviso se anuncia aunque la fila movida desaparezca al recargar.
  const location = useLocation()
  const navigate = useNavigate()
  const [announcement, setAnnouncement] = useState<string>(() => (location.state as { notice?: string } | null)?.notice ?? '')
  // El aviso se lee una vez: se borra del historial para que no reaparezca al recargar o volver atrás.
  useEffect(() => {
    if ((location.state as { notice?: string } | null)?.notice) {
      navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
    }
    // Solo al montar: el estado que importa es el de la llegada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // «Ya lo saqué» de la notificación (?sacado=fecha).
  const [params, setParams] = useSearchParams()
  useThawDone({
    householdId,
    date: params.get(THAWED_PARAM),
    today,
    reminders: thaw,
    onDone: (message) => {
      setParams({}, { replace: true })
      setAnnouncement(message)
      if (day.status === 'ready') day.reload()
    },
  })
  const thawRows = useLeaving(thaw, (reminder) => [thawKey(reminder)])
  // El aviso de «Pasar a la nevera», con «Deshacer» para lo último que se movió.
  const [thawNotice, setThawNotice] = useState<{ name: string; message: string; ids: string[]; error: string | null } | null>(null)
  const [undone, setUndone] = useState(0)
  const noticeRef = useRef<HTMLDivElement>(null)
  // El foco pasa al aviso al desaparecer el botón.
  useEffect(() => {
    if (!thawNotice || thawNotice.ids.length === 0) return
    const focused = document.activeElement
    if (focused === document.body || focused?.closest('[data-thaw-row]')) noticeRef.current?.focus({ preventScroll: true })
  }, [thawNotice])
  const meals = usePendingMeals(householdId, today, 0)
  const [scope, setScope] = useDayScope()
  const { choosable, mine, shown } = scopedPeople(day.status === 'ready' ? day.people : [], scope, userId)
  const onlyUserId = mine ? userId : null
  const warnings =
    day.status === 'ready' ? shownWarnings(day, withAutoAway(day, today, now), today, now, { userId, mine }) : []
  // Lo que falta comprar, con el mismo cálculo que la notificación; se recuenta al confirmar (cambia el stock).
  const {
    missing,
    loaded: missingLoaded,
    failed: missingFailed,
    retry: retryMissing,
  } = useMissingShopping(
    householdId,
    today,
    onlyUserId,
    day.status === 'ready' ? day.confirmations.reduce((count, item) => count + item.logs.length, 0) : 0,
  )
  const missingCount = missing.today.length + missing.tomorrow.length
  // Restos del stock por revisar (issue 420): son de la casa, se miren sus comidas o no.
  const stockKey =
    day.status === 'ready'
      ? `${day.confirmations.reduce((count, item) => count + item.logs.length, 0)}|${day.stock.reduce((sum, item) => sum + item.quantity, 0)}`
      : ''
  const scraps = useStockScraps(householdId, today, day.status === 'ready' ? day : null, stockKey)
  const scrapAnswers = useScrapAnswers(householdId, () => {
    scraps.retry()
    if (day.status === 'ready') day.reload()
  })
  const scrapRows = scrapAnswers.visible(scraps.groups)
  const handleMoved = ({ key, name, ids, partial }: ThawMovedRow) => {
    const row = thawRows.rows.find((candidate) => candidate.key === key)
    if (row) thawRows.touch(key, row.item)
    // Solo hay un aviso: lo contestado de un resto se da por bueno.
    scrapAnswers.commit()
    setThawNotice({
      name,
      message: partial ? `En la nevera: parte de ${name}.` : `En la nevera: ${name}.`,
      ids,
      error: partial ? 'No se ha podido pasar todo a la nevera. Revisa la lista.' : null,
    })
    if (day.status === 'ready') day.reload()
  }
  const undoThaw = async () => {
    if (!householdId || !thawNotice) return
    const { ids, name, message } = thawNotice
    setThawNotice({ name, message, ids: [], error: null })
    const { error } = await putBack(householdId, ids, 'freezer')
    setUndone((count) => count + 1)
    setThawNotice(
      error
        ? { name, message, ids: [], error: 'No se ha podido devolver todo al congelador. Revísalo en Stock.' }
        : { name, message: `${name}: vuelve al congelador.`, ids: [], error: null },
    )
    if (day.status === 'ready') day.reload()
  }
  const thawLeaving = thawRows.rows.every((row) => row.leaving)
  // El exceso de kcal que «Hoy» propone aligerar: aquí se dice y se lleva allí.
  const offer = day.status === 'ready' && userId ? compensationState(day, userId, today, now).offer : null
  const hasWarnings = warnings.length > 0 || offer !== null
  // Lo «hay / no hay» que lleva demasiado sin renovarse (#280): es de la casa.
  const stale = day.status === 'ready' ? staleFoods(day.catalog.foods.values(), day.presence, today) : []
  // «Casa» en una casa de varios: se dice a quién le falta cada comida.
  const wholeHouse = choosable && !mine
  // Las secciones salen a la vez: una que llega tarde empujaría a las de debajo (issue 354).
  const contentReady = useSettled(today, day.status === 'ready', meals.status !== 'loading' && missingLoaded && thawLoaded && scraps.loaded)
  // Al llegar con #sección, se va a ella una vez, cuando lo de encima ya está pintado.
  const arrived = useRef(false)
  useEffect(() => {
    if (arrived.current || !location.hash || !contentReady) return
    const target = document.getElementById(location.hash.slice(1))
    if (!target) return
    arrived.current = true
    target.scrollIntoView?.({ block: 'start' })
  })
  // Nada que descongelar ni revisar, y nada por confirmar en la vista.
  const uncheckedDay =
    thawFailed && missingFailed ? BOTH_UNCHECKED : thawFailed ? THAW_UNCHECKED : missingFailed ? MISSING_UNCHECKED : null
  const unchecked = [uncheckedDay, scraps.failed ? SCRAPS_UNCHECKED : null].filter(Boolean).join(' ') || null
  const retryUnchecked = () => {
    if (thawFailed) retryThaw()
    if (missingFailed) retryMissing()
    if (scraps.failed) scraps.retry()
  }
  const upToDate =
    unchecked === null &&
    thawLoaded &&
    thawRows.rows.length === 0 &&
    !hasWarnings &&
    missingLoaded &&
    missingCount === 0 &&
    scraps.loaded &&
    scrapRows.length === 0 &&
    stale.length === 0 &&
    meals.status === 'ready' &&
    pendingOf(meals.meals, onlyUserId).length === 0

  return (
    <>
      <BackLink to={todayPath(today, today, undefined, scope)} label="Hoy" />
      <PageHeader title="Pendientes" />
      <p
        role="status"
        className={announcement ? 'mb-4 flex items-start gap-2 rounded-card bg-secondary p-3 text-body' : 'sr-only'}
      >
        {announcement && <CircleCheck className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />}
        <span>{announcement}</span>
      </p>
      {(day.status === 'loading' || (day.status === 'ready' && !contentReady)) && <PendingSkeleton />}
      {day.status === 'failed' && (
        <Card>
          <p role="alert" className="text-body text-destructive">
            {DAY_LOAD_FAILED}
          </p>
          <Button type="button" variant="outline" onClick={day.reload}>
            Reintentar
          </Button>
        </Card>
      )}
      {contentReady && day.status === 'ready' && (
        <div className="flex flex-col gap-4">
          {choosable && <ScopeSwitch scope={scope} onChange={setScope} />}
          {unchecked && (
            <Card className="items-start">
              <p role="alert" className="text-body text-destructive">
                {unchecked}
              </p>
              <Button type="button" variant="outline" onClick={retryUnchecked}>
                Reintentar
              </Button>
            </Card>
          )}
          {thawRows.rows.length > 0 && householdId && (
            <Fold
              out={thawLeaving}
              enter={thawRows.rows.every((row) => row.enter)}
              onGone={() => thawRows.done(...thawRows.rows.map((row) => row.key))}
              outClassName="-mb-4"
            >
              <section className="flex flex-col" aria-labelledby="pending-thaw">
                <h2 id="pending-thaw" className={SECTION_CLASS}>
                  Descongelar
                </h2>
                <ThawNotice
                  rows={thawRows.rows}
                  today={today}
                  householdId={householdId}
                  onMoved={handleMoved}
                  onGone={thawRows.done}
                  undone={undone}
                  leaving={thawLeaving}
                />
              </section>
            </Fold>
          )}
          {missingCount > 0 && <MissingSection todayItems={missing.today} tomorrowItems={missing.tomorrow} date={today} />}
          {/* Antes que los avisos: es lo que cambia con «Mi día · Casa» y tiene que verse al cambiar. */}
          <MealsSection
            state={meals}
            userId={onlyUserId}
            sayWhenDone={thaw.length > 0 || hasWarnings || missingCount > 0 || scrapRows.length > 0 || stale.length > 0}
            today={today}
            scope={scope}
            people={wholeHouse ? shown : []}
          />
          {scrapRows.length > 0 && <ScrapSection groups={scrapRows} today={today} onAnswer={(group, answer) => {
            setThawNotice(null)
            scrapAnswers.request(group, answer)
          }} titleClassName={SECTION_CLASS} />}
          {householdId && (
            <PresenceReview
              householdId={householdId}
              stale={stale}
              presence={day.presence}
              titleClassName={SECTION_CLASS}
              onChanged={day.reload}
            />
          )}
          {hasWarnings && (
            <section className="flex flex-col gap-2" aria-labelledby="pending-warnings">
              <h2 id="pending-warnings" className={SECTION_CLASS}>
                Avisos de la dieta
              </h2>
              <div className="rounded-card bg-card px-3 shadow-recipiente dark:ring-1 dark:ring-border">
                {offer && (
                  <Notice
                    icon={Flame}
                    title={`Hoy vas a pasarte ~${formatDecimal(offer.forecastKcal - offer.targetKcal, 0)} kcal`}
                    detail="Puedes aligerarlo en Hoy"
                    to={todayPath(today, today, undefined, scope)}
                    className={warnings.length > 0 ? 'rounded-none border-b border-border py-2.5' : 'py-2.5'}
                  />
                )}
                <DayWarnings
                  warnings={warnings}
                  userId={userId}
                  isToday
                  // La tarjeta de otra persona solo se ve en «Casa».
                  mealLink={(meal, personId) => todayPath(today, today, meal, personId === userId ? scope : 'house')}
                />
              </div>
            </section>
          )}
          {/* Siempre visible: el viaje puede quedar fuera de los días que se enseñan arriba. */}
          <Card>
            <p className="text-section">¿Varios días sin apuntar?</p>
            <Button asChild variant="outline">
              <Link to={resolveRangePath(scope)}>
                <CalendarRange aria-hidden />
                Apuntar varios días
              </Link>
            </Button>
          </Card>
          {upToDate && (
            <Card className="items-center py-6 text-center">
              <CircleCheck className="size-8 text-muted-foreground" strokeWidth={1.9} aria-hidden />
              <p className="text-section">Todo al día</p>
              <p className="text-body text-muted-foreground">
                {wholeHouse ? 'No tenéis' : 'No tienes'} nada que descongelar, comprar ni confirmar.
              </p>
            </Card>
          )}
        </div>
      )}
      <FloatingNotice
        ref={noticeRef}
        message={thawNotice ? thawNotice.message : scrapAnswers.message}
        onDismiss={thawNotice ? () => setThawNotice(null) : scrapAnswers.commit}
        onUndo={thawNotice ? (thawNotice.ids.length > 0 ? () => void undoThaw() : undefined) : scrapAnswers.undo}
        className="mt-2"
      >
        {(thawNotice ? thawNotice.error : scrapAnswers.error) && (
          <p role="alert" className="rounded-card bg-card p-3 text-body text-destructive shadow-flotante dark:ring-1 dark:ring-border">
            {thawNotice ? thawNotice.error : scrapAnswers.error}
          </p>
        )}
      </FloatingNotice>
    </>
  )
}
