import { CalendarCheck, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { Appear } from '@/components/Appear'
import { InviteCode } from '@/components/InviteCode'
import { FloatingNotice } from '@/components/FloatingNotice'
import { usePulseOnChange } from '@/components/usePulseOnChange'
import { scrollBehavior, slideIn } from '@/components/motion'
import { useSlideDirection } from '@/components/slideDirection'
import { useFirstLoad } from '@/components/useFirstLoad'
import { useSettled } from '@/components/useSettled'
import { TodaySkeleton, TodaySubtitleSkeleton } from '@/components/Skeleton'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { addDays, isValidISODate, todayISO } from '@/lib/dates'
import { fetchInviteCode, fetchMembers } from '@/lib/household'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { placeExtraMeals, type ExtraMeal } from '@/lib/extraMeals'
import { recordedMeals } from '@/lib/dayMenu'
import { withAutoAway } from '@/lib/mealAutoAway'
import { mealUsage } from '@/lib/mealConsumption'
import { hasResolvableMeal } from '@/lib/mealRange'
import { currentMeal } from '@/lib/mealSchedule'
import { stockNotices } from '@/lib/stockView'
import { DAY_LOAD_FAILED } from '@/lib/today'
import { DAY_PARAM, MEAL_PARAM, ROUTES, resolveRangePath, todayPath, type DayScope } from '@/routes/paths'
import { cn } from '@/lib/utils'
import { needsAttention, shownWarnings } from '@/lib/shownWarnings'
import { isNoPlanDay } from '@/lib/dayView'
import { hasLog, isConfirmable } from '@/lib/pendingMeals'
import { CompensationNotice } from './today/CompensationNotice'
import { eatsNothing, firstPendingMeal, isDropped, mealHeading } from './today/compensationView'
import { DaySummary } from './today/DaySummary'
import { ExtraMealButton } from './today/ExtraMealButton'
import { ExtraMealCard } from './today/ExtraMealCard'
import { FitNowContext } from './today/fitNowContext'
import { FitNowSheet } from './today/FitNowSheet'
import { useFitArrivals } from './today/useFitArrivals'
import { useFitNow } from './today/useFitNow'
import { extraIsNow } from './today/extraMealView'
import { DroppedMealCard } from './today/Lightened'
import { staleFoods } from '@/lib/presenceAge'
import { MealSlot } from './today/MealSlot'
import { PendingSummary } from './today/PendingSummary'
import { RecordedMealCard } from './today/RecordedMealCard'
import { ReviewNotice } from './today/ReviewNotice'
import { MealCard } from './today/MealCard'
import { peekConfirmed } from './today/justConfirmed'
import { useShakeMarks } from './today/useShakeMarks'
import type { AdditionNotice } from './today/useAdditions'
import { ScopeSwitch } from './today/ScopeSwitch'
import { useDayPortions } from './today/useDayPortions'
import { useExtraGesture } from './today/useExtraGesture'
import { useReservedStock } from './today/useReservedStock'
import { useStockScraps } from './today/useStockScraps'
import { useSwitchOrigins } from './today/useSwitchOrigins'
import { scopedPeople, useDayScope } from './today/useDayScope'
import { useFinishPack } from './today/useFinishPack'
import { useMealTimes } from './today/useMealTimes'
import { useMissingShopping } from './today/useMissingShopping'
import { usePendingMeals } from './today/usePendingMeals'
import { useAppNow } from './today/useAppNow'
import { useCelebration } from './today/useCelebration'
import { useCompensation } from './today/useCompensation'
import { useOpenMeals } from './today/useOpenMeals'
import { useScrollToMeal } from './today/useScrollToMeal'
import { useSubstitutedDinner } from './today/useSubstitutedDinner'
import { useThawReminders } from './today/useThawReminders'

const WEEKDAY_FORMAT = new Intl.DateTimeFormat('es-ES', { weekday: 'short' })
const HOUSEHOLD_SIZE = 2

// «Sáb. 19/12»: día abreviado y fecha numérica corta, sin año.
export function formatToday(date: Date): string {
  const weekday = WEEKDAY_FORMAT.format(date).replace('.', '')
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${weekday[0].toUpperCase()}${weekday.slice(1)}. ${day}/${month}`
}

// Código de invitación mientras el hogar no esté completo; null en cuanto se une la pareja y undefined mientras se mira.
function usePendingInviteCode(householdId: string | null, isAdmin: boolean): string | null | undefined {
  const [code, setCode] = useState<string | null | undefined>(isAdmin ? undefined : null)

  useEffect(() => {
    if (!householdId || !isAdmin) return
    let ignore = false
    void fetchMembers(householdId)
      .then(async (members) => {
        const isFull = (members.data?.length ?? 0) >= HOUSEHOLD_SIZE
        const code = isFull ? null : (await fetchInviteCode(householdId)).data
        if (!ignore) setCode(code)
      })
      .catch(() => {
        if (!ignore) setCode(null)
      })
    return () => {
      ignore = true
    }
  }, [householdId, isAdmin])

  return householdId && isAdmin ? code : null
}

// Hoy no lleva parámetro: la dirección «/» sigue siendo la de Hoy.

function DayNav({ date, today, scope }: { date: string; today: string; scope: DayScope }) {
  return (
    <div className="flex gap-2">
      <Button asChild variant="outline" size="icon">
        <Link to={todayPath(addDays(date, -1), today, undefined, scope)} aria-label="Día anterior">
          <ChevronLeft strokeWidth={1.9} aria-hidden />
        </Link>
      </Button>
      <Button asChild variant="outline" size="icon">
        <Link to={todayPath(addDays(date, 1), today, undefined, scope)} aria-label="Día siguiente">
          <ChevronRight strokeWidth={1.9} aria-hidden />
        </Link>
      </Button>
    </div>
  )
}

// Sin menú para el día: si la casa ya tiene dietas, ninguna cubre este día; si no, hay que importar la primera.
function NoDietCard({ hasDiets, isToday, back }: { hasDiets: boolean; isToday: boolean; back: string }) {
  if (hasDiets && !isToday) {
    return (
      <Card>
        <CardTitle>Ninguna dieta cubre este día</CardTitle>
        <CardDescription>Este día queda fuera de la vigencia de tus dietas.</CardDescription>
        <Button asChild variant="outline">
          <Link to={back}>Volver a hoy</Link>
        </Button>
      </Card>
    )
  }
  return (
    <Card>
      <CardTitle>{hasDiets ? 'Ninguna dieta cubre este día' : 'Aún no hay dieta para este día'}</CardTitle>
      <CardDescription>
        {hasDiets ? 'Importa la dieta nueva para ver qué toca en cada comida.' : 'Importa tu dieta para ver qué toca en cada comida.'}
      </CardDescription>
      <Button asChild variant="outline">
        <Link to={ROUTES.importDiet}>Importar dieta</Link>
      </Button>
    </Card>
  )
}

export function TodayPage() {
  const auth = useAuth()
  const membership = auth.status === 'signedIn' ? auth.membership : null
  const householdId = membership?.householdId ?? null
  const inviteCode = usePendingInviteCode(householdId, membership?.role === 'admin')
  const [params] = useSearchParams()
  const now = useAppNow()
  const today = todayISO(now)
  const requested = params.get(DAY_PARAM) ?? ''
  const date = isValidISODate(requested) ? requested : today
  const badDate = requested !== '' && !isValidISODate(requested)
  const loadedDay = useDayPortions(householdId, date, { live: true })
  const dayDirection = useSlideDirection(date)
  const takenShakes = useShakeMarks(householdId, date)
  // Lo que había antes de cambiar de opción, para decir qué otras comidas se mueven (issue 303).
  const switches = useSwitchOrigins(date)
  const userId = auth.status === 'signedIn' ? auth.session.user.id : null
  const day = useReservedStock(loadedDay, householdId, userId, date)
  const { times: mealTimes, loaded: mealTimesLoaded } = useMealTimes(householdId, userId)
  const requestedMeal = MEAL_ORDER.find((meal) => meal === params.get(MEAL_PARAM)) ?? null
  const nowCard = useRef<HTMLElement>(null)

  // Lo que se acaba de añadir a una comida o quitar de ella, con su «Deshacer» (fase 36 C).
  const [added, setAdded] = useState<AdditionNotice | null>(null)
  const [rejectedOn, setRejectedOn] = useState<string | null>(null)
  const { pack: finishPack, done: packDone, dismiss: dismissPack } = useFinishPack(householdId, date, () => {
    setAdded(null)
    setRejectedOn(null)
    if (day.status !== 'loading') day.reload()
  })
  // Los avisos de «hecho» salen en el mismo sitio: el nuevo sustituye al anterior.
  const arrivals = useFitArrivals(date)
  const showAdded = (notice: AdditionNotice) => {
    if (notice.extraId) arrivals.add(notice.extraId)
    dismissPack()
    setRejectedOn(null)
    setAdded(notice)
  }
  const showRejected = () => {
    dismissPack()
    setAdded(null)
    setRejectedOn(date)
  }
  const packNotice = useRef<HTMLDivElement>(null)
  const addedNotice = useRef<HTMLDivElement>(null)
  // «Qué encaja ahora» (issue 117): lo que sobra en casa; apuntarlo se avisa como lo añadido, con «Deshacer».
  const fitNow = useFitNow({ householdId, userId, day, today, now, onNotice: showAdded })
  const undoAdded = added?.undo
  // Tras «Deshacer», las tarjetas pulsan cuando vuelven a como estaban.
  const dayCards = useRef<HTMLDivElement>(null)
  const pulseCards = usePulseOnChange(dayCards, day.status === 'ready' ? day.confirmations : null)
  const stock = day.status === 'ready' ? day.stock : null
  // Aligerar un exceso (issue 108): la propuesta o lo aceptado de quien tiene la sesión, y el «Deshacer» de «Hoy no».
  const compensation = useCompensation(day, householdId, userId, date)
  const substituted = useSubstitutedDinner(day, householdId, userId)
  const light = compensation && userId ? { userId, actions: compensation, substituted } : undefined
  const compensationNotice = useRef<HTMLDivElement>(null)
  const accepted = compensation?.accepted
  // «Aligerar» desaparece al tocarlo: el foco pasa a lo que lo sustituye.
  useEffect(() => {
    if (accepted && document.activeElement === document.body) compensationNotice.current?.focus({ preventScroll: true })
  }, [accepted])
  // El aviso del envase desaparece con su botón enfocado: el foco pasa al mensaje en lugar de perderse.
  useEffect(() => {
    if (packDone && document.activeElement === document.body) packNotice.current?.focus({ preventScroll: true })
  }, [packDone, stock])
  // Lo mismo al mover el batido: su botón se va con él a la otra comida.
  useEffect(() => {
    if (added && document.activeElement === document.body) addedNotice.current?.focus({ preventScroll: true })
  }, [added, stock])
  const dietLabel = day.status === 'ready' ? day.dietLabel : null
  const [scope, setScope] = useDayScope()
  const { choosable, mine, shown } = scopedPeople(day.status === 'ready' ? day.people : [], scope, userId)
  const shownIds = shown.map((person) => person.member.userId)
  // Día sin plan (mejora 104): marcado fuera todo el día en Plan, Hoy lo dice y las tarjetas van vacías.
  const noPlanShown = day.status === 'ready' ? shown.filter((person) => isNoPlanDay(person, day.menu)) : []
  const todayLink = todayPath(today, today, undefined, scope)
  // Las reales más lo que se resuelve solo: lo de quien lo tenía «fuera» en el plan.
  const confirmations = day.status === 'ready' ? withAutoAway(day, date, now) : []
  const nowMeal =
    day.status === 'ready' && date === today
      ? currentMeal(
          // «Ahora» salta a la primera comida que a alguien de la vista le falta por confirmar.
          day.menu
            .filter(
              (entry) =>
                !entry.isFree &&
                shown.some((person) => !isDropped(person, entry.meal) && !hasLog(confirmations, date, entry.meal, person.member.userId)),
            )
            .map((entry) => entry.meal),
          now,
          mealTimes,
        )
      : null
  // Para colocar el aviso, la recién quitada sigue contando como «Ahora»: así no cambia de sitio al aceptar.
  const noticeNowMeal =
    day.status === 'ready' && date === today
      ? currentMeal(
          day.menu
            .filter((entry) => !entry.isFree && shown.some((person) => !hasLog(confirmations, date, entry.meal, person.member.userId)))
            .map((entry) => entry.meal),
          now,
          mealTimes,
        )
      : null
  const isToday = date === today
  const me = day.status === 'ready' ? shown.find((person) => person.member.userId === userId) : undefined
  // El aviso va justo encima de la primera comida que queda (o debajo, si es la de «Ahora», para que se vea al abrir);
  // sin ninguna, al final.
  const noticeMeal = day.status === 'ready' && me ? firstPendingMeal(day, me, confirmations, date) : null
  const notice =
    day.status === 'ready' && me && compensation && (compensation.offer || noticeMeal || compensation.uncompensatedKcal > 0) ? (
      <CompensationNotice
        key="compensation"
        ref={compensationNotice}
        compensation={compensation}
        view={day}
        person={me}
        date={date}
        now={now}
        times={mealTimes}
        others={shown.filter((person) => person !== me).map((person) => person.member.displayName)}
        onRejected={showRejected}
      />
    ) : null
  // Las puntuales del día de quienes se ven, colocadas por su hora entre las comidas del plan (fase 48).
  const visibleExtras = (day.status === 'ready' ? (day.extraMeals ?? []) : []).filter((extra) =>
    extra.people.some((person) => shownIds.includes(person.userId)),
  )
  // Issue 302: lo apuntado en comidas que ya no cubre ninguna dieta se sigue viendo y corrigiendo.
  const recorded = day.status === 'ready' ? recordedMeals(day.menu, confirmations, date, shownIds) : []
  const dayMeals =
    day.status === 'ready' ? MEAL_ORDER.filter((meal) => recorded.includes(meal) || day.menu.some((entry) => entry.meal === meal)) : []
  const dayRows = day.status === 'ready' ? placeExtraMeals(dayMeals, arrivals.rows(visibleExtras), date, mealTimes) : []
  // Sin menú pero con algo apuntado por alguien de la casa (en «Mi día» puede ser solo de la otra persona).
  const hasHistory =
    day.status === 'ready' &&
    day.menu.length === 0 &&
    (recordedMeals([], confirmations, date, day.people.map((person) => person.member.userId)).length > 0 ||
      (day.extraMeals?.length ?? 0) > 0)
  // La puntual recién confirmada (issue 448): mientras cae la tapa sigue contando como pendiente.
  const extraGesture = useExtraGesture(visibleExtras, showAdded)
  // «Ahora» es la primera puntual pendiente cuya hora ha llegado y va antes de la comida que toca.
  const nowExtraId =
    dayRows.flatMap((row) => (row.kind === 'extra' && extraIsNow({ extra: extraGesture.cardExtra(row.extra), today, now, nowMeal, times: mealTimes }) ? [row.extra.id] : []))[0] ?? null
  const { isOpen: isMealOpen, toggle: toggleMeal } = useOpenMeals(
    `${date}|${requestedMeal ?? ''}`,
    day.status === 'ready',
    // Con una puntual en «Ahora» no se despliega la comida que viene detrás.
    requestedMeal ?? (nowExtraId ? null : nowMeal),
  )
  // Con una comida pedida en la dirección (desde «Pendientes») se va a ella, también en días pasados; si no, a «Ahora».
  // La recién confirmada manda: cae la tapa sobre ella, se recoge y luego suben las barras (issue 109).
  const [arrived] = useState(() => peekConfirmed(date))
  const celebrated = arrived?.date === date ? arrived.meal : null
  const scrollMeal: MealType | null = celebrated ?? requestedMeal ?? (nowExtraId ? null : nowMeal)
  const scrollExtraId = celebrated || requestedMeal ? null : nowExtraId
  // «Ahora» estimada sin datos del día, para que el esqueleto nazca ya desplazado a su tarjeta: la pedida
  // en la dirección o, hoy, la que toca por hora y horario propio (con el de por defecto mientras llega).
  // Puede fallar si las confirmaciones cambian la real; el scroll final corrige unos píxeles.
  const estimatedMeal = requestedMeal ?? (isToday ? currentMeal(MEAL_ORDER, now, mealTimes) : null)
  const estimatedIndex = estimatedMeal ? MEAL_ORDER.indexOf(estimatedMeal) : null
  // Los avisos de la lista que se arreglan en esta misma pantalla. Cada toque es una petición nueva, aunque se repita.
  const [goTo, setGoTo] = useState<{ meal: MealType } | null>(null)
  const openMeal = (meal: MealType) => {
    if (!isMealOpen(meal)) toggleMeal(meal)
    setGoTo({ meal })
  }
  useEffect(() => {
    if (!goTo) return
    const card = document.getElementById(`meal-${date}-${goTo.meal}`)
    card?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
    card?.querySelector<HTMLElement>('button[aria-expanded]')?.focus({ preventScroll: true })
    // Solo al pedirlo: cambiar de día no repite el viaje.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goTo])
  const goToCompensation = () => {
    compensationNotice.current?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
    compensationNotice.current?.focus({ preventScroll: true })
  }
  const { reminders: thaw, loaded: thawLoaded } = useThawReminders({
    householdId,
    userId,
    today,
    now,
    view: day.status === 'ready' && isToday ? day : null,
    mealTimes: mealTimesLoaded ? mealTimes : null,
  })
  // Lo que dicen los avisos de hoy. Cambia con cada registro (también cuando confirma la segunda persona) y, lo que falta
  // comprar, también con lo que hay en casa.
  const todayHousehold = isToday && day.status === 'ready' ? householdId : null
  const logCount = day.status === 'ready' ? day.confirmations.reduce((count, item) => count + item.logs.length, 0) : 0
  const stockKey = day.status === 'ready' ? `${day.stock.length}|${day.stock.reduce((sum, item) => sum + item.quantity, 0)}` : ''
  const pendingMeals = usePendingMeals(todayHousehold, today, logCount)
  const { missing, loaded: missingLoaded } = useMissingShopping(todayHousehold, today, mine ? userId : null, `${logCount}|${stockKey}`)
  const scraps = useStockScraps(todayHousehold, today, isToday && day.status === 'ready' ? day : null, `${logCount}|${stockKey}`)
  // La pantalla se pinta de una vez: un aviso que llega después empujaría las comidas bajo el dedo (issue 354).
  const contentReady = useSettled(
    date,
    day.status === 'ready',
    mealTimesLoaded && inviteCode !== undefined && (!isToday || (pendingMeals.status !== 'loading' && missingLoaded && thawLoaded && scraps.loaded)),
  )
  const firstLoad = useFirstLoad('today', contentReady)
  const { celebration, finish: endCelebration } = useCelebration(date, contentReady && mealTimesLoaded)
  const summaryConfirmations =
    celebration && celebration.phase !== 'bars'
      ? confirmations.map((item) =>
          item.date === date && item.meal === celebration.meal
            ? { ...item, logs: item.logs.filter((log) => !celebration.userIds.includes(log.userId)) }
            : item,
        )
      : confirmations
  const canScroll = contentReady && (requestedMeal !== null || (mealTimesLoaded && (isToday || celebrated !== null)))
  const skeletonCardRef = useScrollToMeal(nowCard, canScroll, `${date}|${requestedMeal ?? ''}`, celebrated ? 'nearest' : 'start')
  const pendingRow =
    householdId && isToday && day.status === 'ready' ? (
      <PendingSummary
        today={today}
        meals={pendingMeals}
        missing={missing}
        thaw={thaw}
        scraps={scraps.groups.map((group) => group.name)}
        stale={staleFoods(day.catalog.foods.values(), day.presence, today).map(({ food, days }) => ({ name: food.name, days }))}
        warnings={day.menu.length > 0 ? shownWarnings(day, confirmations, date, now, { userId, mine }).filter(needsAttention) : []}
        scope={scope}
        userId={mine ? userId : null}
        selfId={userId}
        offer={notice ? (compensation?.offer ?? null) : null}
        onLighten={goToCompensation}
        onMeal={openMeal}
      />
    ) : null

  const extraCard = (extra: ExtraMeal) =>
    day.status === 'ready' && (
      <ExtraMealCard
        key={extra.id}
        extra={extraGesture.cardExtra(extra)}
        people={shown}
        catalog={day.catalog}
        householdId={householdId ?? ''}
        today={today}
        now={now}
        isNow={extra.id === nowExtraId}
        ref={extra.id === scrollExtraId ? nowCard : undefined}
        gesture={extraGesture.gestureOf(extra.id)}
        onConfirmed={(confirmed) => extraGesture.start(extra.id, confirmed)}
        onUndo={extraGesture.cancel}
        scope={scope}
        onChanged={day.reload}
      />
    )
  const recordedCard = (meal: MealType) =>
    day.status === 'ready' && (
      <RecordedMealCard
        key={meal}
        meal={meal}
        date={date}
        people={shown}
        mine={mine}
        confirmation={confirmations.find((item) => item.date === date && item.meal === meal)}
        householdId={householdId ?? ''}
        now={now}
        times={mealTimes}
        ref={meal === scrollMeal ? nowCard : undefined}
        onNotice={showAdded}
        onChanged={day.reload}
      />
    )

  return (
    <>
      <PageHeader
        title={formatToday(new Date(`${date}T12:00:00`))}
        subtitle={dietLabel ?? (day.status === 'loading' ? <TodaySubtitleSkeleton /> : undefined)}
        action={<DayNav date={date} today={today} scope={scope} />}
      />
      {badDate && (
        <p role="status" className="mb-2 text-body text-muted-foreground">
          La fecha del enlace no es válida. Se muestra hoy.
        </p>
      )}
      {contentReady && inviteCode && (
        <Card className="mb-2">
          <CardTitle>Invita a tu pareja</CardTitle>
          <CardDescription>Pásale este código para que se una a tu casa.</CardDescription>
          <InviteCode code={inviteCode} />
        </Card>
      )}
      {userId && date === today && contentReady && day.status === 'ready' && (
        <ReviewNotice userId={userId} nextReviewOn={day.people.find((person) => person.member.userId === userId)?.profile?.nextReviewOn} today={today} />
      )}
      {(day.status === 'loading' || (day.status === 'ready' && !contentReady)) && <TodaySkeleton scope={scope} nowIndex={estimatedIndex} nowCardRef={skeletonCardRef} />}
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
      {date !== today && !(day.status === 'ready' && day.menu.length === 0 && !hasHistory) && (
        <Button asChild variant="outline" className="mb-2 min-h-11 self-start">
          <Link to={todayLink}>Volver a hoy</Link>
        </Button>
      )}
      {/* Sin dieta para hoy sigue quedando lo pendiente de días anteriores. */}
      {contentReady && day.status === 'ready' && day.menu.length === 0 && pendingRow && (
        <div className="mb-2 flex flex-col gap-2 empty:hidden">{pendingRow}</div>
      )}
      {contentReady && hasHistory && (
        <div className="mb-2 flex flex-col gap-2">
          {choosable && <ScopeSwitch scope={scope} onChange={setScope} />}
          <p className="text-body text-muted-foreground">
            {dayRows.length > 0
              ? 'Ninguna dieta cubre este día. Esto es lo que quedó apuntado.'
              : 'Ninguna dieta cubre este día y no apuntaste nada. En «Casa» está lo demás.'}
          </p>
          {dayRows.map((row) => (row.kind === 'extra' ? extraCard(row.extra) : recordedCard(row.meal)))}
        </div>
      )}
      {contentReady && day.status === 'ready' && day.menu.length === 0 && (!hasHistory || isToday) && (
        <NoDietCard hasDiets={day.hasDiets} isToday={date === today} back={todayLink} />
      )}
      {contentReady && day.status === 'ready' && day.menu.length > 0 && (
        <FitNowContext value={fitNow.api}>
          <div key={date} ref={dayCards} className={cn('flex flex-col gap-2', slideIn(dayDirection), firstLoad && dayDirection === null && 'stagger-in')}>
            {choosable && <ScopeSwitch scope={scope} onChange={setScope} />}
            {pendingRow}
            {noPlanShown.length > 0 && (
              <p className="text-body font-[650]">
                Día sin plan
                {noPlanShown.length < shown.length && (
                  <span className="font-normal text-muted-foreground">
                    {' · '}
                    {noPlanShown.map((person) => person.member.displayName).join(', ')}
                  </span>
                )}
              </p>
            )}
            {/* Con la clave, al pasar de «Mi día» a «Casa» el resumen se funde en vez de saltar. */}
            <div key={scope} className={choosable ? 'animate-in fade-in-0 duration-250 ease-enter' : undefined}>
              <DaySummary
                view={{ ...day, extraMeals: extraGesture.summaryExtras(day.extraMeals)?.filter((extra) => !arrivals.isOut(extra.id)) }}
                countMs={arrivals.any ? 300 : undefined}
                people={shown}
                menu={day.menu}
                confirmations={summaryConfirmations}
                date={date}
                now={now}
                isToday={isToday}
                userId={userId}
                folded={!mine && shown.length > 1}
              />
            </div>
            {hasResolvableMeal({ menu: day.menu, people: day.people, confirmations }, date, now, shownIds) && (
              <Button asChild variant="outline" className="min-h-11 w-full">
                <Link to={resolveRangePath(scope, { from: date, to: date })}>
                  <CalendarCheck aria-hidden />
                  Resolver las comidas pendientes del día
                </Link>
              </Button>
            )}
            {dayRows.flatMap((row) => {
              if (row.kind === 'extra') {
                const { id } = row.extra
                if (!arrivals.has(id)) return [extraCard(row.extra)]
                // El hueco de la lista va dentro, para que se abra y se cierre con la tarjeta.
                return [
                  <Appear key={id} show={!arrivals.isOut(id)} enter arriving slow className="-mt-2" innerClassName="pt-2">
                    {extraCard(row.extra)}
                  </Appear>,
                ]
              }
              const entry = day.menu.find((candidate) => candidate.meal === row.meal)
              if (!entry) return [recordedCard(row.meal)]
              const here = entry.meal === noticeMeal && notice ? [notice] : []
              const before = entry.meal === noticeNowMeal ? [] : here
              const after = entry.meal === noticeNowMeal ? here : []
              // Quién la tiene aligerada, sustituida o quitada: al crecer, la tarjeta espera 160 ms al aviso.
              const lightKey = shown
                .filter(
                  (person) =>
                    person.lightened?.includes(entry.meal) || person.substituted?.includes(entry.meal) || isDropped(person, entry.meal),
                )
                .map((person) => person.member.userId)
                .join(',')
              const slot = (isGone: boolean, render: (switched: boolean) => ReactNode) => (
                <MealSlot key={entry.meal} view={shownIds.join(',')} lightKey={lightKey} dropped={isGone} render={render} />
              )
              // Quitada para quienes se ven y sin nada más en ella (batido o añadidos): solo dice que no hace falta.
              const dropped = shown.every(
                (person) => eatsNothing(person, entry.meal) && !hasLog(confirmations, date, entry.meal, person.member.userId),
              )
              if (dropped && shown.length > 0) {
                const original = day.uncompensated?.people.find((person) => person.member.userId === shown[0].member.userId)
                return [
                  ...before,
                  slot(true, (switched) => (
                    <DroppedMealCard
                      switched={switched}
                      meal={entry.meal}
                      date={date}
                      label={mealHeading(entry.meal, mealTimes, date)}
                      dish={(original?.menu.find((item) => item.meal === entry.meal) ?? entry).option?.name ?? ''}
                      light={light}
                      mine={mine}
                      people={shown}
                      confirmable={isConfirmable(date, entry.meal, now, mealTimes)}
                    />
                  )),
                  ...after,
                ]
              }
              return [
                ...before,
                slot(false, (switched) => (
                  <MealCard
                    restored={switched}
                    takenShakes={takenShakes}
                    entry={entry}
                    menu={day.menu}
                    people={shown}
                    mine={mine}
                    scope={scope}
                    catalog={day.catalog}
                    ref={entry.meal === scrollMeal ? nowCard : undefined}
                    isNow={entry.meal === nowMeal && nowExtraId === null}
                    date={date}
                    // Solo de lo que come quien se ve: en «Mi día», no lo de la opción de la otra persona (#366). Las
                    // cantidades siguen siendo las de toda la casa.
                    notices={stockNotices(
                      entry,
                      { ...day, people: shown },
                      day.stock,
                      today,
                      mealUsage(entry, day, date),
                      mealUsage(entry, day, date, { onlyPending: true }),
                      date === today,
                    )}
                    finishPack={finishPack}
                    times={mealTimes}
                    householdId={householdId ?? ''}
                    now={now}
                    confirmation={confirmations.find((item) => item.meal === entry.meal)}
                    view={day}
                    dayConfirmations={confirmations}
                    onNotice={showAdded}
                    onChanged={day.reload}
                    origin={switches.originOf(entry.meal)}
                    onSwitch={(origin) => switches.remember(entry.meal, origin)}
                    rotation={userId ? { batches: day.batches, perPerson: mine && day.people.length > 1, userId } : undefined}
                    celebrating={celebration?.meal === entry.meal ? { phase: celebration.phase, onEnd: endCelebration } : undefined}
                    open={isMealOpen(entry.meal)}
                    onToggle={() => toggleMeal(entry.meal)}
                    light={light}
                  />
                )),
                ...after,
              ]
            })}
            {noticeMeal === null && notice}
            <ExtraMealButton date={date} scope={scope} />
          </div>
          <FitNowSheet
            view={day}
            person={shown.find((person) => person.member.userId === fitNow.sheetUser) ?? null}
            confirmations={confirmations}
            scope={scope}
            onClose={fitNow.closeSheet}
            // Tras apuntar, el foco pasa al aviso.
            onClosed={() => {
              if (added?.extraId) addedNotice.current?.focus({ preventScroll: true })
            }}
          />
        </FitNowContext>
      )}
      <FloatingNotice
        message={rejectedOn === date ? 'Vale, hoy se queda como está.' : null}
        onDismiss={() => setRejectedOn(null)}
        onUndo={() => {
          setRejectedOn(null)
          pulseCards()
          void compensation?.undoReject()
        }}
        className="mt-2"
      />
      <FloatingNotice ref={packNotice} message={packDone} onDismiss={dismissPack} className="mt-2" />
      <FloatingNotice
        ref={addedNotice}
        message={added?.message ?? null}
        onDismiss={() => setAdded(null)}
        onUndo={
          undoAdded
            ? () => {
                setAdded(null)
                if (!added?.ownPulse) pulseCards()
                const extraId = added?.extraId
                if (extraId) arrivals.remove(extraId, visibleExtras.find((extra) => extra.id === extraId))
                undoAdded().then((result) => {
                  // Si deshacer falla se dice y se puede reintentar, en vez de dejar la comida como no estaba.
                  if (result.error) {
                    if (extraId) arrivals.restore(extraId)
                    setAdded({ message: result.error.message, undo: undoAdded, extraId, ownPulse: added?.ownPulse })
                  } else if (day.status !== 'loading') day.reload()
                })
              }
            : undefined
        }
        className="mt-2"
      />
    </>
  )
}
