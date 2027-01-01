import { Printer, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { FloatingNotice } from '@/components/FloatingNotice'
import { usePulseOnChange } from '@/components/usePulseOnChange'
import { PlanDietLineSkeleton, PlanSkeleton } from '@/components/Skeleton'
import { PageHeader } from '@/components/PageHeader'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { addDays, formatDayLong, mondayOf, todayISO } from '@/lib/dates'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { eligibleDiets } from '@/lib/dietWeekImpact'
import { batchSummary, proposeBatches } from '@/lib/planBatches'
import { weekDates, type PlannedMeal } from '@/lib/planResolve'
import { loadPlanWeek, type PlanWeek } from '@/lib/planWeek'
import { watchWrites } from '@/lib/dataCache'
import { recall, remember } from '@/lib/screenMemory'
import { useBackgroundRefresh } from '@/lib/useDataVersion'
import { wholeWeekOpenDays, wholeWeekReach } from '@/lib/planWholeWeek'
import { currentDiet, latestDiet, needsNewDiet } from '@/lib/planDiet'
import { dismissDietNotice, dismissedDietNotice } from '@/lib/dietNoticeDismissed'
import { doneMeal, isConfirmedByAll, loggedLines } from '@/lib/planDone'
import { removeAwayEntries } from '@/lib/plan'
import { bringDays, bringScope } from '@/lib/bringMeal'
import { awayRuns, plannedMealsOn } from '@/lib/planAway'
import { dietChoicesPath, ownOptionPath, planSearchPath, planWeekPath, printPlanPath, ROUTES } from '@/routes/paths'
import { DietEndingCard, DietLine, NoDietWeekCard } from './DietNotices'
import { DoneMealCard } from './DoneMealCard'
import { BatchEditor } from './BatchEditor'
import { BringSheet } from './BringSheet'
import { BatchSection, type SavedBatch } from './BatchSection'
import { cn } from '@/lib/utils'
import { DayStrip } from './DayStrip'
import { slideIn } from '@/components/motion'
import { useSlideDirection } from '@/components/slideDirection'
import { MissingDietMeals } from './MissingDietMeals'
import { mondayFromParam } from './mondayFromParam'
import { OwnOptionForm } from './OwnOptionForm'
import { PlanLoadError } from './PlanLoadError'
import { AwayBlock } from './AwayBlock'
import type { MarkedAway } from './AwayRange'
import { PlanMealCard } from './PlanMealCard'
import { PlanSearch } from './PlanSearch'
import { markedAwayText } from './planText'
import { RESTORED_TEXT } from './removeAbsence'
import { mealKey, usePlanActions } from './usePlanActions'
import { mealParam, useOwnOption } from './useOwnOption'
import { useBringMeal } from './useBringMeal'
import { usePlanOptionInfo } from './usePlanOptionInfo'
import { WeekNav } from './WeekNav'
import { useAppNow } from '../today/useAppNow'

export function PlanPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const monday = mondayFromParam(params.get('semana'))
  // «Revisar tanda» es una ruta (?tanda=<plato>): el atrás del móvil vuelve al plan y un refresco la conserva.
  const batchDishId = params.get('tanda')

  const today = todayISO(useAppNow())
  const [week, setWeek] = useState<PlanWeek | null>(() => recall(`plan|${householdId}|${monday}`))
  const [loadError, setLoadError] = useState<string | null>(null)
  // Recién marcado en «Fuera varios días»: se abre su primer día, con el bloque y «Deshacer».
  const [marked] = useState(() => (location.state as { marked?: MarkedAway } | null)?.marked)
  // Al entrar directo en «Nueva opción» (recarga), se vuelve al día de esa comida.
  const [selectedDate, setSelectedDate] = useState(() => marked?.from ?? params.get('opcion')?.split('.')[0] ?? params.get('dia') ?? today)
  const [reloads, setReloads] = useState(0)
  // La dieta cuyo aviso se ha cerrado ahora; lo cerrado otras veces se lee del móvil.
  const [dismissedNow, setDismissedNow] = useState<string | null>(null)

  const dayHeading = useRef<HTMLHeadingElement>(null)
  const noticeRegion = useRef<HTMLDivElement>(null)
  const reviewOrigin = useRef<string | null>(null)
  const wasReviewing = useRef(false)
  const reloadWaiters = useRef<(() => void)[]>([])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    const { isCurrent } = watchWrites()
    loadPlanWeek(householdId, monday).then(({ data, error }) => {
      if (ignore) return
      setLoadError(error?.message ?? null)
      if (data) {
        remember(`plan|${householdId}|${monday}`, data, isCurrent)
        // Con la semana ya a la vista (de la última visita), un cambio hecho mientras tanto manda sobre lo cargado.
        setWeek((now) => (now?.monday === monday && reloads === 0 && !isCurrent() ? now : data))
      }
      reloadWaiters.current.splice(0).forEach((done) => done())
    })
    return () => {
      ignore = true
    }
  }, [householdId, monday, reloads])

  useBackgroundRefresh((isCurrent) => {
    if (!householdId) return
    void loadPlanWeek(householdId, monday).then(({ data }) => {
      if (!data || !isCurrent()) return
      remember(`plan|${householdId}|${monday}`, data, isCurrent)
      setWeek((now) => (now?.monday === monday ? data : now))
    })
  })

  // Al volver de «Revisar tanda» el foco regresa al botón que la abrió, o al título del día si ya no existe.
  useEffect(() => {
    if (wasReviewing.current && !batchDishId) {
      const origin = [...document.querySelectorAll<HTMLElement>('[data-review-dish]')].find(
        (element) => element.dataset.reviewDish === reviewOrigin.current,
      )
      ;(origin ?? dayHeading.current)?.focus()
    }
    wasReviewing.current = Boolean(batchDishId)
  }, [batchDishId])

  const reload = useCallback(() => {
    setLoadError(null)
    setReloads((count) => count + 1)
  }, [])
  // Recarga la semana que se vea (descarta las cargas en vuelo, que pueden ser de antes de guardar) y avisa al llegar.
  const reloadAndWait = () =>
    new Promise<void>((resolve) => {
      reloadWaiters.current.push(resolve)
      reload()
    })

  const current = week?.monday === monday ? week : null
  // Al llegar desde «en qué comidas se gasta» (?dia=, ?comida=) se abre ese día y se baja hasta la comida, también
  // viniendo de «Buscar en el plan», que es esta misma pantalla.
  const dayParam = params.get('dia')
  const [openedKey, setOpenedKey] = useState(location.key)
  if (dayParam && openedKey !== location.key) {
    setOpenedKey(location.key)
    setSelectedDate(dayParam)
  }
  const targetMeal = params.get('comida')
  const scrolled = useRef<string | null>(null)
  const hasWeek = current !== null
  useEffect(() => {
    if (!targetMeal || !hasWeek || scrolled.current === location.key) return
    scrolled.current = location.key
    document.querySelector(`[data-meal="${CSS.escape(targetMeal)}"]`)?.scrollIntoView?.({ block: 'start' })
  }, [targetMeal, hasWeek, location.key])
  const actions = usePlanActions({ householdId, current, setWeek, reload })
  // Tras «Deshacer», el día pulsa cuando vuelve a como estaba.
  const dayContent = useRef<HTMLDivElement>(null)
  const pulseDay = usePulseOnChange(dayContent, week)
  const viewerId = auth.status === 'signedIn' ? auth.session.user.id : undefined
  const own = useOwnOption({
    householdId,
    monday,
    today,
    viewerId,
    announce: ({ text, action }) => actions.setNotice({ text, action }),
    messageKey: mealKey,
    reload: reloadAndWait,
  })
  const { setNotice } = actions
  useEffect(() => {
    if (!marked || !householdId) return
    setNotice({
      text: markedAwayText(marked.names, marked.from, marked.to),
      undo:
        marked.added.length === 0
          ? undefined
          : async () => {
              setNotice(null)
              const { error } = await removeAwayEntries(householdId, marked.added)
              setNotice({ text: error ? error.message : RESTORED_TEXT })
              reload()
            },
    })
    // El aviso es de una sola vez: ni al volver atrás ni al recargar.
    navigate({ search: location.search }, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marked, householdId])

  // El día que se ve: el elegido, hoy si cae en la semana o, si no, el lunes.
  const dates = weekDates(monday)
  const activeDate = dates.includes(selectedDate) ? selectedDate : dates.includes(today) ? today : monday
  const dayDirection = useSlideDirection(activeDate)
  const goToWeek = (target: string) => {
    // Cambiar de semana conserva el día de la semana que se estaba mirando.
    setSelectedDate(addDays(target, dates.indexOf(activeDate)))
    setParams({ semana: target })
    setLoadError(null)
    actions.resetMessages()
  }

  const bringing = useBringMeal({
    householdId,
    current,
    today,
    viewerId,
    setWeek,
    setNotice: actions.setNotice,
    reload,
  })
  const sheetMeal = bringing.sheet
    ? current?.days.flatMap((candidate) => candidate.meals).find((meal) => mealKey(meal) === bringing.sheet?.key)
    : undefined
  const sheetDays = useMemo(
    () => (current && sheetMeal ? bringDays(current.days, sheetMeal, today, current.confirmations ?? []) : []),
    [current, sheetMeal, today],
  )
  const sheetExtra = useMemo(
    () =>
      sheetMeal
        ? { meal: sheetMeal.meal, options: sheetDays.flatMap((item) => (item.option && !item.disabled ? [{ ...item.option, broughtFrom: item.date }] : [])) }
        : null,
    [sheetMeal, sheetDays],
  )
  const optionInfo = usePlanOptionInfo(householdId, monday, current, activeDate, reloads, sheetExtra)
  if (!householdId) return null
  const thisMonday = mondayOf(today)

  const summaries = current?.summaries ?? current?.diets ?? []
  const inForce = current ? currentDiet(summaries, today) : null
  // La del día que se ve, que en otra semana puede tener otro número o ser otra.
  const shown = current ? currentDiet(summaries, activeDate) : null
  // La de hoy; si aún no ha empezado ninguna, la que viene.
  const chooseIn = inForce?.diet ?? latestDiet(summaries)
  const hasMeals = current?.days.some((candidate) => candidate.meals.length > 0) ?? false
  const noticeDismissed =
    inForce !== null && (dismissedNow === inForce.diet.id || dismissedDietNotice(viewerId ?? '') === inForce.diet.id)

  const tools: RowMenuItem[] = [
    {
      label: 'Buscar en el plan',
      to: planSearchPath(monday),
      // Al cerrar se vuelve a la misma semana y el mismo día.
      state: { fromPlan: true, day: activeDate },
      icon: <Search className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />,
    },
    { label: 'Fuera varios días', to: planWeekPath(monday, 'fuera'), separatorBefore: true },
    { label: 'Fuera cada semana', to: planWeekPath(monday, 'reglas') },
    ...(current && eligibleDiets(current.diets, monday).length > 0
      ? [{ label: 'Semana de la dieta', to: planWeekPath(monday, 'rotacion') }]
      : []),
    { label: 'Copiar de otra semana', to: planWeekPath(monday, 'copiar') },
    ...(chooseIn ? [{ label: 'Elegir opciones', to: dietChoicesPath(chooseIn.id), separatorBefore: true }] : []),
    { label: 'Opciones propias', to: ROUTES.ownOptions, separatorBefore: !chooseIn },
    { label: 'Importar dieta', to: ROUTES.importDiet },
  ].map((item) => ({ ...item, srName: '' }))

  const header = (
    <>
      <PageHeader
        title="Plan"
        action={
          <div className="flex shrink-0 items-center gap-2">
            {(!current || hasMeals) && (
              <Button asChild variant="outline">
                <Link to={printPlanPath(monday)}>
                  <Printer strokeWidth={1.9} aria-hidden />
                  Nevera
                </Link>
              </Button>
            )}
            <RowMenu name="" label="Más acciones del plan" items={tools} triggerVariant="outline" />
          </div>
        }
      />
      {!current && !loadError && <PlanDietLineSkeleton />}
      {shown && hasMeals && (
        <DietLine
          current={shown}
          label={shown.diet.id === inForce?.diet.id ? 'Dieta actual' : shown.diet.startsOn > today ? 'Próxima dieta' : 'Dieta anterior'}
          repeating={noticeDismissed && shown.diet.id === inForce?.diet.id && shown.over && inForce.over}
        />
      )}
      <WeekNav
        monday={monday}
        thisMonday={thisMonday}
        onWeek={goToWeek}
        onThisWeek={() => {
          goToWeek(thisMonday)
          setSelectedDate(today)
        }}
      />
    </>
  )

  // «Buscar en el plan» (?buscar=): el atrás del móvil sale de él. Cambiar de semana o escribir no suma historial.
  const query = params.get('buscar')
  if (query !== null) {
    const searching = location.state as { fromPlan?: boolean; day?: string } | null
    const search = (week: string, text: string) => setParams({ semana: week, buscar: text }, { replace: true, state: location.state })
    return (
      <PlanSearch
        householdId={householdId}
        monday={monday}
        today={today}
        query={query}
        onQuery={(text) => search(monday, text)}
        onWeek={(week) => search(week, query)}
        onClose={() => {
          if (searching?.day) setSelectedDate(searching.day)
          if (searching?.fromPlan) navigate(-1)
          else setParams({ semana: monday }, { replace: true })
        }}
      />
    )
  }

  if (!current) {
    return (
      <>
        {header}
        {loadError ? <PlanLoadError message={loadError} onRetry={reload} /> : <PlanSkeleton />}
      </>
    )
  }

  const openBatch = (dishId: string) => {
    reviewOrigin.current = dishId
    actions.setBatchError(null)
    setParams({ semana: monday, tanda: dishId }, { state: { fromPlan: true } })
  }
  // Se vuelve atrás en el historial si la pantalla se abrió desde el plan; si se llegó directo o desde otra
  // pantalla («Elige tus opciones»), se reemplaza por la semana.
  const closeBatch = () => {
    actions.setBatchError(null)
    if (location.state?.fromPlan) navigate(-1)
    else setParams({ semana: monday }, { replace: true })
  }

  const meals = current.days.flatMap((candidate) => candidate.meals)
  const adding = own.param ? meals.find((meal) => mealParam(meal) === own.param && !meal.slot.isFree) : undefined
  const addingDiet = current.diets.find((diet) => diet.id === adding?.diet.id)
  if (own.param && !(adding && addingDiet)) return <Navigate replace to={{ search: `?semana=${monday}` }} />
  if (adding && addingDiet) {
    return (
      <OwnOptionForm
        key={own.param}
        householdId={householdId}
        meal={adding.meal}
        title="Nueva opción"
        subtitle={`${MEAL_LABEL[adding.meal]} · ${formatDayLong(adding.date)}`}
        backLabel="Volver al plan"
        submitLabel="Añadir opción"
        savingLabel="Añadiendo…"
        plan={{ diet: addingDiet, planned: adding, people: current.people, viewerId }}
        saving={own.saving}
        error={own.error}
        duplicateId={own.duplicateId}
        onCancel={own.close}
        onSave={(input, recipients) => own.save(current, adding, input, recipients)}
        onUseExisting={(existing, recipients) => own.useExisting(current, adding, addingDiet, existing, recipients)}
        onEditExisting={(existing) => navigate(ownOptionPath(existing.id))}
      />
    )
  }

  const proposals = proposeBatches(current.days, current.dishes, current.people.length, today)
  const reviewing = batchDishId ? proposals.find((proposal) => proposal.dish.id === batchDishId) : undefined
  if (batchDishId && !reviewing) return <Navigate replace to={{ search: `?semana=${monday}` }} />
  if (reviewing) {
    return (
      <BatchEditor
        key={reviewing.dish.id}
        proposal={reviewing}
        peopleCount={current.people.length}
        saving={actions.working}
        error={actions.batchError}
        onCancel={closeBatch}
        onSave={async (input) => {
          if (await actions.saveBatch(input)) closeBatch()
        }}
      />
    )
  }

  // Dónde se ofrece traer (o deshacer) la comida de otro día.
  const scopeOf = (meal: PlannedMeal) => {
    const userIds = current.people.map((person) => person.userId)
    const logged = (current.confirmations ?? []).find((item) => item.date === meal.date && item.meal === meal.meal)?.logs ?? []
    return bringScope(meal, today, userIds, logged.filter((log) => !log.auto).map((log) => log.userId), viewerId)
  }

  const day = current.days.find((candidate) => candidate.date === activeDate)
  const runs = awayRuns(current.manualAway ?? [], (date) => plannedMealsOn(current.diets, date))
  const saved: SavedBatch[] = current.records.batches.flatMap((batch) => {
    const dish = current.dishes.get(batch.dishId)
    return dish ? [{ batch, dish, summary: batchSummary(batch, current.days, dish, current.people.length) }] : []
  })

  return (
    <>
      {header}
      {loadError && <PlanLoadError message={loadError} onRetry={reload} />}
      {hasMeals && inForce && needsNewDiet(inForce) && !noticeDismissed && (
        <DietEndingCard
          current={inForce}
          onDismiss={() => {
            dismissDietNotice(viewerId ?? '', inForce.diet.id)
            setDismissedNow(inForce.diet.id)
            // El botón desaparece con el aviso: el foco vuelve al título del día.
            dayHeading.current?.focus({ preventScroll: true })
          }}
        />
      )}
      {!hasMeals ? (
        <NoDietWeekCard diets={summaries} monday={monday} />
      ) : (
        <div className="flex flex-col gap-3">
          <DayStrip days={current.days} selected={activeDate} onSelect={setSelectedDate} people={current.people} today={today} />
          <div className="flex items-baseline gap-2 pt-2">
            <h2 ref={dayHeading} data-day-heading tabIndex={-1} className="text-section outline-none">
              {formatDayLong(activeDate)}
            </h2>
            {activeDate === today && <span className="text-label text-muted-foreground">hoy</span>}
          </div>
          {activeDate < today && (
            <p className="-mt-2 text-label font-normal text-muted-foreground">Este día ya pasó: aquí solo se mira.</p>
          )}
          <div key={activeDate} ref={dayContent} className={cn('flex flex-col gap-3', slideIn(dayDirection))}>
            {actions.awayError && (
              <p role="alert" className="text-body text-destructive">
                {actions.awayError}
              </p>
            )}
            <AwayBlock
              date={activeDate}
              today={today}
              runs={runs}
              people={current.people}
              meals={day?.meals ?? []}
              onRemove={(person, dates) => {
                // El botón desaparece con el bloque: el foco vuelve al título del día.
                dayHeading.current?.focus({ preventScroll: true })
                void actions.removeAway(person, dates)
              }}
            />
            {day && day.meals.length > 0 ? (
              day.meals.map((meal) => {
                const userIds = current.people.map((person) => person.userId)
                const names = { foods: current.foodNames ?? new Map<string, string>(), dishes: current.dishes }
                const done = doneMeal(meal, userIds, current.confirmations ?? [], today, names)
                const card = done ? (
                  <DoneMealCard
                    meal={meal}
                    people={current.people}
                    done={done}
                    today={today}
                    badges={
                      <>
                        {meal.fromPreviousDiet && <Badge className="bg-card">Dieta anterior</Badge>}
                        {meal.batchId && <Badge className="bg-card">Tanda</Badge>}
                      </>
                    }
                  />
                ) : (
                <PlanMealCard
                  meal={meal}
                  people={current.people}
                  logged={loggedLines(meal, userIds, current.confirmations ?? [], names)}
                  busy={actions.busyKeys.includes(mealKey(meal)) || bringing.busyKey === mealKey(meal)}
                  error={actions.mealErrors[mealKey(meal)] ?? null}
                  onChoose={actions.choose}
                  onChoosePerson={actions.choosePerson}
                  onSameForAll={actions.sameForAll}
                  onRestore={actions.restorePersons}
                  batchDishId={current.records.batches.find((batch) => batch.id === meal.batchId)?.dishId}
                  optionInfo={optionInfo}
                  onAddOption={(target) => {
                    actions.clearMessages()
                    own.open(target)
                  }}
                  wholeWeekReach={meal.option
                      ? wholeWeekReach(
                          wholeWeekOpenDays(current.days, meal.meal, meal.option, today, (planned) =>
                            isConfirmedByAll(planned, userIds, current.confirmations ?? []),
                          ).days,
                          meal.meal,
                          meal.option,
                          today,
                        )
                      : 0}
                  onWholeWeek={actions.wholeWeek}
                  bringScope={scopeOf(meal)}
                  viewerId={viewerId}
                  swap={bringing.swap?.key === mealKey(meal) ? bringing.swap : null}
                  onBring={(target) => {
                    const scope = scopeOf(target)
                    actions.clearMessages()
                    if (scope) bringing.open(target, scope)
                  }}
                  onRevert={(target, userId) => {
                    const scope = scopeOf(target)
                    if (scope) void bringing.revert(target, userId, scope)
                  }}
                  onAway={actions.away}
                  onEatHome={actions.eatHome}
                  ruleUserIds={current.records.ruleAway
                    ?.filter((entry) => entry.date === meal.date && entry.meal === meal.meal)
                    .map((entry) => entry.userId)}
                />
                )
                return (
                  <div key={meal.meal} data-meal={meal.meal} className="scroll-mt-4">
                    {card}
                  </div>
                )
              })
            ) : null}
            <MissingDietMeals date={activeDate} diets={current.diets} emptyDay={!day?.meals.length} />
          </div>
          <BatchSection
            proposals={proposals}
            saved={saved}
            busy={actions.working}
            error={actions.batchError}
            onReview={(proposal) => openBatch(proposal.dish.id)}
            onUndo={(batchId) => {
              pulseDay()
              void actions.undoBatch(batchId)
            }}
          />
        </div>
      )}
      {bringing.sheet && sheetMeal && (
        <BringSheet
          key={bringing.sheet.id}
          open={bringing.sheet.open}
          meal={sheetMeal}
          days={sheetDays}
          scope={bringing.sheet.scope}
          people={current.people}
          viewerId={viewerId}
          today={today}
          optionInfo={optionInfo}
          batchDishId={current.records.batches.find((batch) => batch.id === sheetMeal.batchId)?.dishId}
          dishes={current.dishes}
          saving={bringing.saving}
          error={bringing.error}
          onBring={(source, userId) => void bringing.bring(sheetMeal, source, userId)}
          onClose={bringing.close}
          onCloseFocus={() =>
            document.querySelector<HTMLElement>(`[data-add-option="${mealParam(sheetMeal)}"]`)?.focus({ preventScroll: true })
          }
        />
      )}
      <FloatingNotice
        ref={noticeRegion}
        message={actions.notice?.text ?? null}
        action={actions.notice?.action}
        onDismiss={() => actions.setNotice(null)}
        onUndo={
          actions.notice?.undo
            ? () => {
                if (!actions.notice?.animated) pulseDay()
                actions.notice?.undo?.()
                noticeRegion.current?.focus({ preventScroll: true })
              }
            : undefined
        }
      />
    </>
  )
}
