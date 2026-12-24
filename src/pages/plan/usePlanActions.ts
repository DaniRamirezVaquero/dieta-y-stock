import { useState, type Dispatch, type SetStateAction } from 'react'
import { todayISO } from '@/lib/dates'
import type { DietOption } from '@/lib/diets'
import { createBatch, deleteBatch, savePlan, setAway, setPersonChoices, type PersonChoiceChange } from '@/lib/plan'
import { batchMealsBrokenBy, type ChoiceChange } from '@/lib/planBatches'
import { choiceIdFor, type BatchMeal, type PlanRecords, type PlannedMeal } from '@/lib/planResolve'
import { applyAway, applyChoiceChanges, applyPersonChoices, restoreMeal, withRecords, type PlanWeek } from '@/lib/planWeek'
import { wholeWeekChanges, wholeWeekReach } from '@/lib/planWholeWeek'
import { batchExitNotice, leftBatchesText, wholeWeekAlreadyNotice, wholeWeekNotice } from './planText'

export const mealKey = (meal: { date: string; meal: string }) => `${meal.date}|${meal.meal}`

export type PlanNotice = { text: string; undo?: () => void; action?: { label: string; to: string } }

type Saved = { error: { message: string } | null }

type Options = {
  householdId: string | undefined
  // La semana que se ve; null mientras carga (las acciones no hacen nada sin ella).
  current: PlanWeek | null
  setWeek: Dispatch<SetStateAction<PlanWeek | null>>
  reload: () => void
}

// Los guardados de «Plan»: elegir opción, opciones por persona, «fuera», «para toda la semana» y tandas.
// Todos pintan ya (optimista) y, si la base de datos dice que no, solo esa comida vuelve a como estaba.
export function usePlanActions({ householdId, current, setWeek, reload }: Options) {
  const [mealErrors, setMealErrors] = useState<Record<string, string>>({})
  const [batchError, setBatchError] = useState<string | null>(null)
  // El aviso flotante de la pantalla; con `undo`, lleva «Deshacer».
  const [notice, setNotice] = useState<PlanNotice | null>(null)
  const [busyKeys, setBusyKeys] = useState<string[]>([])
  const [working, setWorking] = useState(false)

  const clearMessages = () => {
    setNotice(null)
  }
  // Al cambiar de semana no queda nada de la anterior.
  const resetMessages = () => {
    clearMessages()
    setBatchError(null)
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
    week: PlanWeek,
    meal: PlannedMeal,
    apply: (records: PlanRecords) => PlanRecords,
    save: () => Promise<Saved>,
  ): Promise<boolean> => {
    const key = mealKey(meal)
    const previous = week.records
    const update = (change: (records: PlanRecords) => PlanRecords) =>
      setWeek((now) => (now && now.monday === week.monday ? withRecords(now, change(now.records)) : now))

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

  const choose = async (meal: PlannedMeal, option: DietOption) => {
    if (!current || !householdId || busyKeys.includes(mealKey(meal))) return
    const change: ChoiceChange = { date: meal.date, meal: meal.meal, optionId: choiceIdFor(meal, option.id) }
    const dropped = batchMealsBrokenBy(current.days, current.records.batches, [change])
    const next = applyChoiceChanges(current.records, [change], dropped)
    const leftBatch = dropped.length > 0 ? current.records.batches.find((batch) => batch.id === meal.batchId) : undefined
    clearMessages()
    const saved = await commit(
      current,
      meal,
      (records) => applyChoiceChanges(records, [change], dropped),
      () => savePlan(householdId, [change], dropped),
    )
    const dish = leftBatch && current.dishes.get(leftBatch.dishId)
    if (saved && leftBatch && dish) {
      setNotice({ text: batchExitNotice(meal, dish.name, !next.batches.some((batch) => batch.id === leftBatch.id)) })
    }
  }

  // Opciones propias de una comida; optionId null = esa persona vuelve a la de la casa.
  const savePersonal = (meal: PlannedMeal, byUser: Array<{ userId: string; optionId: string | null }>) => {
    if (!current || !householdId || busyKeys.includes(mealKey(meal))) return
    const changes: PersonChoiceChange[] = byUser.map((item) => ({ date: meal.date, meal: meal.meal, ...item }))
    clearMessages()
    return commit(
      current,
      meal,
      (records) => applyPersonChoices(records, changes),
      () => setPersonChoices(householdId, changes),
    )
  }

  const choosePerson = (meal: PlannedMeal, userId: string, option: DietOption | null) =>
    savePersonal(meal, [{ userId, optionId: option?.id ?? null }])

  const sameForAll = (meal: PlannedMeal) =>
    savePersonal(meal, (current?.people ?? []).map(({ userId }) => ({ userId, optionId: null })))

  const restorePersons = (meal: PlannedMeal, byUser: Array<{ userId: string; optionId: string }>) => savePersonal(meal, byUser)

  const away = (meal: PlannedMeal, userId: string, isAway: boolean) => {
    if (!current || !householdId || busyKeys.includes(mealKey(meal))) return
    const entry = { date: meal.date, meal: meal.meal, userId }
    return commit(
      current,
      meal,
      (records) => applyAway(records, entry, isAway),
      () => setAway(householdId, entry, isAway),
    )
  }

  // La opción de esta comida, en todos los días de la semana que la ofrecen.
  const wholeWeek = async (meal: PlannedMeal) => {
    const option = meal.option
    if (!current || !householdId || !option || working) return
    const today = todayISO()
    const started = today > current.monday
    const changes = wholeWeekChanges(current.days, meal.meal, option, today)
    const keys = [mealKey(meal), ...changes.map(mealKey)]
    if (keys.some((key) => busyKeys.includes(key))) return
    clearMessages()
    setMealErrors((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== mealKey(meal))))
    const announce = (text: string, undo?: () => void) => setNotice({ text, undo })
    const reach = wholeWeekReach(current.days, meal.meal, option, today)
    if (changes.length === 0) {
      announce(wholeWeekAlreadyNotice(meal.meal, option.name, reach, started))
      return
    }
    const dropped = batchMealsBrokenBy(current.days, current.records.batches, changes)
    // Lo que había elegido la casa en cada día reescrito (null = ninguna elección guardada), para «Deshacer».
    const previous: ChoiceChange[] = changes.map((change) => ({
      date: change.date,
      meal: change.meal,
      optionId: current.records.choices.find((choice) => choice.date === change.date && choice.meal === change.meal)?.optionId ?? null,
    }))
    const undo = async () => {
      setNotice(null)
      await withBusy(keys, async () => {
        const { error } = await savePlan(householdId, previous, [])
        if (error) {
          setMealErrors((now) => ({ ...now, [mealKey(meal)]: error.message }))
          return
        }
        setWeek((now) =>
          now && now.monday === current.monday ? withRecords(now, applyChoiceChanges(now.records, previous, [])) : now,
        )
        setNotice({
          text: 'Vuelve a como estaba.' + (dropped.length > 0 ? ' Las comidas que salieron de su tanda no vuelven a ella.' : ''),
        })
        reload()
      })
    }
    setWorking(true)
    await withBusy(keys, async () => {
      const { error } = await savePlan(householdId, changes, dropped)
      if (error) {
        setMealErrors((now) => ({ ...now, [mealKey(meal)]: error.message }))
        return
      }
      // Se pinta ya, antes de la recarga: al soltar las comidas, ninguna enseña la elección vieja.
      setWeek((now) =>
        now && now.monday === current.monday ? withRecords(now, applyChoiceChanges(now.records, changes, dropped)) : now,
      )
      announce(wholeWeekNotice(meal.meal, option.name, reach, started) + leftBatchesText(dropped.length), undo)
      reload()
    })
    setWorking(false)
  }

  // Devuelve si se guardó, para que la pantalla cierre la revisión.
  const saveBatch = async (input: { dishId: string; cookOn: string; meals: BatchMeal[] }): Promise<boolean> => {
    if (!householdId) return false
    setWorking(true)
    setBatchError(null)
    const { error } = await createBatch(householdId, input)
    setWorking(false)
    if (error) {
      setBatchError(error.message)
      return false
    }
    reload()
    return true
  }

  const undoBatch = async (batchId: string) => {
    setWorking(true)
    setBatchError(null)
    const { error } = await deleteBatch(batchId)
    setWorking(false)
    if (error) setBatchError(error.message)
    else reload()
  }

  return {
    mealErrors,
    batchError,
    setBatchError,
    notice,
    setNotice,
    busyKeys,
    working,
    clearMessages,
    resetMessages,
    choose,
    choosePerson,
    sameForAll,
    restorePersons,
    away,
    wholeWeek,
    saveBatch,
    undoBatch,
  }
}
