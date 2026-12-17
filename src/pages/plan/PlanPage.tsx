import { ChevronLeft, ChevronRight, Printer } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { Loading } from '@/components/Loading'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { addDays, formatDayLong, formatDayRecent, formatWeekRange, mondayOf, todayISO } from '@/lib/dates'
import type { RotationWeek } from '@/lib/dietLabels'
import { dietsWithPlanRecords } from '@/lib/dietWeekImpact'
import { setDietWeek, type DietOption, type DietSummary } from '@/lib/diets'
import { createBatch, deleteBatch, savePlan, setAway, setPersonChoices, type PersonChoiceChange } from '@/lib/plan'
import { batchMealsBrokenBy, batchSummary, proposeBatches, type ChoiceChange } from '@/lib/planBatches'
import { copyWeekChoices } from '@/lib/planCopy'
import { dietVigencia, weekChecks } from '@/lib/planWeekStatus'
import { wholeWeekChanges, wholeWeekReach } from '@/lib/planWholeWeek'
import { choiceIdFor, weekDates, type BatchMeal, type PlanRecords, type PlannedMeal } from '@/lib/planResolve'
import {
  applyAway,
  applyChoiceChanges,
  applyPersonChoices,
  loadPlanWeek,
  restoreMeal,
  withRecords,
  type PlanWeek,
} from '@/lib/planWeek'
import { printPlanPath, ROUTES } from '@/routes/paths'
import { BatchEditor } from './BatchEditor'
import { BatchSection, type SavedBatch } from './BatchSection'
import { AwayRange } from './AwayRange'
import { AwayRules } from './AwayRules'
import { CopyWeek } from './CopyWeek'
import { WeekCheck } from './WeekCheck'
import { WeekGlance } from './WeekGlance'
import { DayStrip } from './DayStrip'
import { DietWeekPicker } from './DietWeekPicker'
import { MissingDietMeals } from './MissingDietMeals'
import { mondayFromParam } from './mondayFromParam'
import { OwnOptionForm } from './OwnOptionForm'
import { PlanLoadError } from './PlanLoadError'
import { PlanMealCard } from './PlanMealCard'
import { mealParam, useOwnOption } from './useOwnOption'
import { usePlanOptionInfo } from './usePlanOptionInfo'
import { batchExitNotice, leftBatchesText, wholeWeekAlreadyNotice, wholeWeekNotice } from './planText'

const NOTHING_TO_COPY = 'No había nada que copiar.'
const mealKey = (meal: { date: string; meal: string }) => `${meal.date}|${meal.meal}`

// «Dieta A · semana 1 de 2 · desde el 15 dic»; con dos dietas en la semana, una detrás de otra.
function dietSubtitle(week: PlanWeek): string | null {
  const today = todayISO()
  const names = week.diets.map((diet, index) =>
    dietVigencia(diet, week.monday, week.diets[index + 1]?.startsOn ?? week.nextDietStart, (iso) => formatDayRecent(iso, today)),
  )
  return names.length > 0 ? names.join(' → ') : null
}

type Saved = { error: { message: string } | null }

export function PlanPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const monday = mondayFromParam(params.get('semana'))
  // «Revisar tanda» es una ruta (?tanda=<plato>): el atrás del móvil vuelve al plan y un refresco la conserva.
  const batchDishId = params.get('tanda')

  const [week, setWeek] = useState<PlanWeek | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [mealErrors, setMealErrors] = useState<Record<string, string>>({})
  const [batchError, setBatchError] = useState<string | null>(null)
  const [copyError, setCopyError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [cardMessage, setCardMessage] = useState<{ key: string; text: string } | null>(null)
  // Al entrar directo en «Nueva opción» (recarga), se vuelve al día de esa comida.
  const [selectedDate, setSelectedDate] = useState(() => params.get('opcion')?.split('.')[0] ?? todayISO())
  const [copyMessage, setCopyMessage] = useState<string | null>(null)
  const [weekMessage, setWeekMessage] = useState<string | null>(null)
  const [weekError, setWeekError] = useState<string | null>(null)
  const [busyKeys, setBusyKeys] = useState<string[]>([])
  const [working, setWorking] = useState(false)
  const [reloads, setReloads] = useState(0)

  const dayHeading = useRef<HTMLHeadingElement>(null)
  const reviewOrigin = useRef<string | null>(null)
  // Al saltar a un día desde el resumen o «Semana lista», el foco pasa a su título.
  const [jumps, setJumps] = useState(0)
  const wasReviewing = useRef(false)
  const reloadWaiters = useRef<(() => void)[]>([])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    loadPlanWeek(householdId, monday).then(({ data, error }) => {
      if (ignore) return
      setLoadError(error?.message ?? null)
      if (data) setWeek(data)
      reloadWaiters.current.splice(0).forEach((done) => done())
    })
    return () => {
      ignore = true
    }
  }, [householdId, monday, reloads])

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

  useEffect(() => {
    if (jumps === 0) return
    dayHeading.current?.focus()
    dayHeading.current?.scrollIntoView?.({ block: 'start' })
  }, [jumps])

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
  const own = useOwnOption({ householdId, monday, announce: setCardMessage, messageKey: mealKey, reload: reloadAndWait })
  // El día que se ve: el elegido, hoy si cae en la semana o, si no, el lunes.
  const dates = weekDates(monday)
  const activeDate = dates.includes(selectedDate) ? selectedDate : dates.includes(todayISO()) ? todayISO() : monday
  const jumpTo = (date: string) => {
    setSelectedDate(date)
    setJumps((count) => count + 1)
  }
  const goToWeek = (target: string) => {
    // Cambiar de semana conserva el día de la semana que se estaba mirando.
    setSelectedDate(addDays(target, dates.indexOf(activeDate)))
    setParams({ semana: target })
    setLoadError(null)
    setCopyMessage(null)
    setCopyError(null)
    setWeekMessage(null)
    setWeekError(null)
    setBatchError(null)
    setNotice(null)
    setCardMessage(null)
  }

  const current = week?.monday === monday ? week : null
  const { info: optionInfo, anomalies } = usePlanOptionInfo(householdId, current, activeDate, reloads)
  if (!householdId) return null
  const thisMonday = mondayOf(todayISO())

  const header = (
    <>
      <PageHeader
        title="Plan"
        subtitle={
          <>
            <span className="block tabular-nums">{formatWeekRange(monday)}</span>
            {current && dietSubtitle(current) && <span className="block tabular-nums">{dietSubtitle(current)}</span>}
          </>
        }
        action={
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link to={printPlanPath(monday)} aria-label="Para la nevera">
                <Printer strokeWidth={1.9} aria-hidden />
                Nevera
              </Link>
            </Button>
            <Button type="button" size="icon" variant="outline" aria-label="Semana anterior" onClick={() => goToWeek(addDays(monday, -7))}>
              <ChevronLeft strokeWidth={1.9} aria-hidden />
            </Button>
            <Button type="button" size="icon" variant="outline" aria-label="Semana siguiente" onClick={() => goToWeek(addDays(monday, 7))}>
              <ChevronRight strokeWidth={1.9} aria-hidden />
            </Button>
          </div>
        }
      />
      {monday !== thisMonday && (
        <Button
          type="button"
          variant="ghost"
          className="-mt-2 mb-2 self-start"
          onClick={() => {
            goToWeek(thisMonday)
            setSelectedDate(todayISO())
          }}
        >
          Esta semana
        </Button>
      )}
    </>
  )

  if (!current) {
    return (
      <>
        {header}
        {loadError ? <PlanLoadError message={loadError} onRetry={reload} /> : <Loading />}
      </>
    )
  }

  const withBusy = async (keys: string[], action: () => Promise<void>) => {
    setBusyKeys((now) => [...now, ...keys])
    try {
      await action()
    } finally {
      setBusyKeys((now) => now.filter((key) => !keys.includes(key)))
    }
  }

  // Optimista: se pinta ya y, si la base de datos dice que no, solo esa comida vuelve a como estaba (lo demás
  // que haya cambiado mientras tanto, y la semana si ya es otra, no se toca). Devuelve si se guardó.
  const commit = async (
    meal: PlannedMeal,
    apply: (records: PlanRecords) => PlanRecords,
    save: () => Promise<Saved>,
  ): Promise<boolean> => {
    const key = mealKey(meal)
    const previous = current.records
    const update = (change: (records: PlanRecords) => PlanRecords) =>
      setWeek((now) => (now && now.monday === current.monday ? withRecords(now, change(now.records)) : now))

    setMealErrors((now) => Object.fromEntries(Object.entries(now).filter(([errorKey]) => errorKey !== key)))
    update(apply)
    let saved = false
    await withBusy([key], async () => {
      const { error } = await save()
      if (!error) {
        saved = true
        return
      }
      update((records) => restoreMeal(records, previous, { date: meal.date, meal: meal.meal }))
      setMealErrors((now) => ({ ...now, [key]: error.message }))
    })
    return saved
  }

  const handleChoose = async (meal: PlannedMeal, option: DietOption) => {
    if (busyKeys.includes(mealKey(meal))) return
    const change: ChoiceChange = {
      date: meal.date,
      meal: meal.meal,
      optionId: choiceIdFor(meal, option.id),
    }
    const dropped = batchMealsBrokenBy(current.days, current.records.batches, [change])
    const next = applyChoiceChanges(current.records, [change], dropped)
    const leftBatch = dropped.length > 0 ? current.records.batches.find((batch) => batch.id === meal.batchId) : undefined
    setNotice(null)
    setCardMessage(null)
    const saved = await commit(
      meal,
      (records) => applyChoiceChanges(records, [change], dropped),
      () => savePlan(householdId, [change], dropped),
    )
    const dish = leftBatch && current.dishes.get(leftBatch.dishId)
    if (saved && leftBatch && dish) {
      setNotice(batchExitNotice(meal, dish.name, !next.batches.some((batch) => batch.id === leftBatch.id)))
    }
  }

  // Opciones propias de una comida; optionId null = esa persona vuelve a la de la casa.
  const savePersonal = (meal: PlannedMeal, byUser: Array<{ userId: string; optionId: string | null }>) => {
    if (busyKeys.includes(mealKey(meal))) return
    const changes: PersonChoiceChange[] = byUser.map((item) => ({ date: meal.date, meal: meal.meal, ...item }))
    setNotice(null)
    setCardMessage(null)
    return commit(
      meal,
      (records) => applyPersonChoices(records, changes),
      () => setPersonChoices(householdId, changes),
    )
  }

  const handleChoosePerson = (meal: PlannedMeal, userId: string, option: DietOption | null) =>
    savePersonal(meal, [{ userId, optionId: option?.id ?? null }])

  const handleSameForAll = (meal: PlannedMeal) =>
    savePersonal(meal, current.people.map(({ userId }) => ({ userId, optionId: null })))

  const handleRestorePersons = (meal: PlannedMeal, byUser: Array<{ userId: string; optionId: string }>) =>
    savePersonal(meal, byUser)

  const handleAway = (meal: PlannedMeal, userId: string, away: boolean) => {
    if (busyKeys.includes(mealKey(meal))) return
    const entry = { date: meal.date, meal: meal.meal, userId }
    return commit(
      meal,
      (records) => applyAway(records, entry, away),
      () => setAway(householdId, entry, away),
    )
  }

  const handleCopy = async (sourceMonday: string) => {
    setWorking(true)
    setCopyMessage(null)
    setCopyError(null)
    const source = await loadPlanWeek(householdId, sourceMonday)
    if (!source.data) {
      setCopyError(source.error.message)
      setWorking(false)
      return
    }
    const changes = copyWeekChoices(source.data.days, current.days)
    if (changes.length === 0) {
      setCopyMessage(NOTHING_TO_COPY)
      setWorking(false)
      return
    }
    const dropped = batchMealsBrokenBy(current.days, current.records.batches, changes)
    const saved = await savePlan(householdId, changes, dropped)
    if (saved.error) setCopyError(saved.error.message)
    else {
      const copied = changes.length === 1 ? 'Copiada 1 elección.' : `Copiadas ${changes.length} elecciones.`
      setCopyMessage(copied + leftBatchesText(dropped.length))
      reload()
    }
    setWorking(false)
  }

  // La opción de esta comida, en todos los días de la semana que la ofrecen.
  const handleWholeWeek = async (meal: PlannedMeal) => {
    const { option } = meal
    if (!option || working) return
    const today = todayISO()
    const started = today > monday
    const changes = wholeWeekChanges(current.days, meal.meal, option, today)
    const keys = [mealKey(meal), ...changes.map(mealKey)]
    if (keys.some((key) => busyKeys.includes(key))) return
    setNotice(null)
    setCardMessage(null)
    setMealErrors((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== mealKey(meal))))
    // El aviso sale en la tarjeta pulsada: ni salta la pantalla ni se pierde el foco.
    const announce = (text: string) => setCardMessage({ key: mealKey(meal), text })
    const reach = wholeWeekReach(current.days, meal.meal, option, today)
    if (changes.length === 0) {
      announce(wholeWeekAlreadyNotice(meal.meal, option.name, reach, started))
      return
    }
    const dropped = batchMealsBrokenBy(current.days, current.records.batches, changes)
    setWorking(true)
    await withBusy(keys, async () => {
      const { error } = await savePlan(householdId, changes, dropped)
      if (error) {
        setMealErrors((now) => ({ ...now, [mealKey(meal)]: error.message }))
        return
      }
      // Se pinta ya, antes de la recarga: al soltar las comidas, ninguna enseña la elección vieja.
      setWeek((now) =>
        now && now.monday === current.monday
          ? withRecords(now, applyChoiceChanges(now.records, changes, dropped))
          : now,
      )
      announce(wholeWeekNotice(meal.meal, option.name, reach, started) + leftBatchesText(dropped.length))
      reload()
    })
    setWorking(false)
  }

  const handleDietWeek = async (diet: DietSummary, week: RotationWeek | null) => {
    if (working) return
    setWorking(true)
    setWeekMessage(null)
    setWeekError(null)
    const { error } = await setDietWeek(householdId, diet.id, monday, week)
    if (error) {
      setWeekError(error.message)
      setWorking(false)
      return
    }
    setWeekMessage(
      week === null
        ? `«${diet.name}» vuelve a su orden normal.`
        : `A partir de la semana del ${formatWeekRange(monday)}, «${diet.name}» va por la semana ${week}.`,
    )
    // Se queda ocupado hasta tener la semana nueva: así el selector no vuelve a mostrar la vieja ni se envía dos veces.
    await reloadAndWait()
    setWorking(false)
  }

  const openBatch = (dishId: string) => {
    reviewOrigin.current = dishId
    setBatchError(null)
    setParams({ semana: monday, tanda: dishId }, { state: { fromPlan: true } })
  }
  // Se vuelve atrás en el historial si la pantalla se abrió desde el plan; si se llegó directo o desde otra
  // pantalla («Elige tus opciones»), se reemplaza por la semana.
  const closeBatch = () => {
    setBatchError(null)
    if (location.state?.fromPlan) navigate(-1)
    else setParams({ semana: monday }, { replace: true })
  }

  const handleSaveBatch = async (input: { dishId: string; cookOn: string; meals: BatchMeal[] }) => {
    setWorking(true)
    setBatchError(null)
    const { error } = await createBatch(householdId, input)
    setWorking(false)
    if (error) {
      setBatchError(error.message)
      return
    }
    closeBatch()
    reload()
  }

  const handleUndoBatch = async (batchId: string) => {
    setWorking(true)
    setBatchError(null)
    const { error } = await deleteBatch(batchId)
    setWorking(false)
    if (error) setBatchError(error.message)
    else reload()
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
        meal={adding}
        diet={addingDiet}
        saving={own.saving}
        error={own.error}
        onCancel={own.close}
        onSave={(input) => own.save(current, adding, input)}
      />
    )
  }

  const proposals = proposeBatches(current.days, current.dishes, current.people.length)
  const reviewing = batchDishId ? proposals.find((proposal) => proposal.dish.id === batchDishId) : undefined
  if (batchDishId && !reviewing) return <Navigate replace to={{ search: `?semana=${monday}` }} />
  if (reviewing) {
    return (
      <BatchEditor
        key={reviewing.dish.id}
        proposal={reviewing}
        peopleCount={current.people.length}
        saving={working}
        error={batchError}
        onCancel={closeBatch}
        onSave={handleSaveBatch}
      />
    )
  }

  const day = current.days.find((candidate) => candidate.date === activeDate)
  const checks = weekChecks({
    days: current.days,
    diets: current.diets,
    monday,
    nextDietStart: current.nextDietStart,
    today: todayISO(),
    anomalies,
  })
  const hasMeals = current.days.some((candidate) => candidate.meals.length > 0)
  const saved: SavedBatch[] = current.records.batches.flatMap((batch) => {
    const dish = current.dishes.get(batch.dishId)
    return dish ? [{ batch, dish, summary: batchSummary(batch, current.days, dish, current.people.length) }] : []
  })

  return (
    <>
      {header}
      {loadError && <PlanLoadError message={loadError} onRetry={reload} />}
      {!hasMeals ? (
        <Card>
          <CardTitle>No hay dieta para esta semana</CardTitle>
          <CardDescription>Importa la dieta para planificar.</CardDescription>
          <Button asChild>
            <Link to={ROUTES.importDiet}>Importar dieta</Link>
          </Button>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          <DayStrip days={current.days} selected={activeDate} onSelect={setSelectedDate} people={current.people} />
          <WeekGlance days={current.days} selected={activeDate} people={current.people} onSelect={jumpTo} />
          <section aria-labelledby="week-block-title" className="flex flex-col gap-2">
            <h2 id="week-block-title" className="text-section">
              Semana
            </h2>
            <AwayRange householdId={householdId} people={current.people} onChanged={reload} />
            {auth.status === 'signedIn' && <AwayRules householdId={householdId} people={current.people} userId={auth.session.user.id} isAdmin={auth.membership?.role === 'admin'} onChanged={reload} />}
            <DietWeekPicker
              monday={monday}
              diets={current.diets}
              dietsWithRecords={dietsWithPlanRecords(current.days)}
              busy={working}
              message={weekMessage}
              error={weekError}
              onChange={handleDietWeek}
            />
            <CopyWeek monday={monday} busy={working} message={copyMessage} error={copyError} onCopy={handleCopy} />
          </section>
          <WeekCheck
            items={checks}
            onGoToMeal={(date) => {
              jumpTo(date)
            }}
          />
          <div role="status" className="text-body text-muted-foreground empty:hidden">
            {notice}
          </div>
          <BatchSection
            proposals={proposals}
            saved={saved}
            busy={working}
            error={batchError}
            onReview={(proposal) => openBatch(proposal.dish.id)}
            onUndo={handleUndoBatch}
          />
          <h2 ref={dayHeading} tabIndex={-1} className="pt-2 text-section outline-none">
            {formatDayLong(activeDate)}
          </h2>
          {day && day.meals.length > 0 ? (
            day.meals.map((meal) => (
              <PlanMealCard
                key={meal.meal}
                meal={meal}
                people={current.people}
                busy={busyKeys.includes(mealKey(meal))}
                error={mealErrors[mealKey(meal)] ?? null}
                onChoose={handleChoose}
                onChoosePerson={handleChoosePerson}
                onSameForAll={handleSameForAll}
                onRestore={handleRestorePersons}
                batchDishId={current.records.batches.find((batch) => batch.id === meal.batchId)?.dishId}
                optionInfo={optionInfo}
                viewerId={auth.status === 'signedIn' ? auth.session.user.id : undefined}
                onAddOption={(target) => {
                  setNotice(null)
                  setCardMessage(null)
                  own.open(target)
                }}
                wholeWeekReach={meal.option ? wholeWeekReach(current.days, meal.meal, meal.option, todayISO()) : 0}
                onWholeWeek={handleWholeWeek}
                onAway={handleAway}
                ruleUserIds={current.records.ruleAway
                  ?.filter((entry) => entry.date === meal.date && entry.meal === meal.meal)
                  .map((entry) => entry.userId)}
                message={cardMessage?.key === mealKey(meal) ? cardMessage.text : null}
              />
            ))
          ) : null}
          <MissingDietMeals date={activeDate} diets={current.diets} emptyDay={!day?.meals.length} />
        </div>
      )}
    </>
  )
}
