import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { bringNotes, broughtNotice, type BringDay, type BringScope } from '@/lib/bringMeal'
import { bringMeal, savePlan, setPersonChoices } from '@/lib/plan'
import { optionHasDish, type PlanRecords, type PlannedMeal } from '@/lib/planResolve'
import { applyChoiceChanges, applyPersonChoices, withRecords, type PlanWeek } from '@/lib/planWeek'
import type { PlanNotice } from './usePlanActions'
import { mealKey } from './usePlanActions'

// El plato que cambia en la tarjeta (#453, apartado «Animación»): primero sale el que había, luego entra el nuevo.
export type Swap = {
  key: string
  id: number
  phase: 'out' | 'in'
  outDir: 'left' | 'right'
  inDir: 'left' | 'right'
  // De quién es el plato que cambia.
  scope: 'house' | string
  // Sale mientras baja la hoja.
  delayed: boolean
}

// El plato viejo sale en 100 ms (desde 40 ms si la hoja baja) y el nuevo entra en cuanto se ha ido.
const OUT_MS = 100
const SHEET_DELAY_MS = 40
const IN_MS = 450

const opposite = (side: 'left' | 'right') => (side === 'left' ? 'right' : 'left')
const sideOf = (from: string, to: string): 'left' | 'right' => (from < to ? 'left' : 'right')

type Options = {
  householdId: string | undefined
  current: PlanWeek | null
  today: string
  viewerId: string | undefined
  setWeek: Dispatch<SetStateAction<PlanWeek | null>>
  setNotice: (notice: PlanNotice | null) => void
  reload: () => void
}

export function useBringMeal({ householdId, current, today, viewerId, setWeek, setNotice, reload }: Options) {
  // La hoja se queda montada mientras baja: `open` la cierra sin perder lo que enseña.
  const [sheet, setSheet] = useState<{ key: string; scope: Exclude<BringScope, null>; id: number; open: boolean } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [swap, setSwap] = useState<Swap | null>(null)
  const timers = useRef<number[]>([])
  const pending = useRef<(() => void) | null>(null)
  const ids = useRef(0)
  const isOpen = useRef(false)
  useEffect(() => {
    isOpen.current = sheet?.open ?? false
  }, [sheet])

  const stop = () => {
    timers.current.splice(0).forEach((timer) => window.clearTimeout(timer))
    pending.current?.()
    pending.current = null
  }
  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), [])

  const animate = (next: Omit<Swap, 'id' | 'phase'>, apply: () => void) => {
    stop()
    const id = (ids.current += 1)
    setSwap({ ...next, id, phase: 'out' })
    pending.current = apply
    const wait = OUT_MS + (next.delayed ? SHEET_DELAY_MS : 0)
    timers.current.push(
      window.setTimeout(() => {
        pending.current = null
        apply()
        setSwap({ ...next, id, phase: 'in' })
      }, wait),
      window.setTimeout(() => setSwap(null), wait + IN_MS),
    )
  }

  const update = (monday: string, change: (records: PlanRecords) => PlanRecords) =>
    setWeek((now) => (now && now.monday === monday ? withRecords(now, change(now.records)) : now))

  const open = (meal: PlannedMeal, scope: Exclude<BringScope, null>) => {
    setError(null)
    setNotice(null)
    setSheet({ key: mealKey(meal), scope, id: (ids.current += 1), open: true })
  }
  const close = useCallback(() => setSheet((now) => now && { ...now, open: false }), [])

  // `userId` null = para toda la casa.
  const bring = async (meal: PlannedMeal, source: BringDay, userId: string | null) => {
    const option = source.option
    if (!current || !householdId || !option || saving) return
    const week = current
    const batch = week.records.batches.find((item) => item.id === meal.batchId)
    const leaves = userId === null && batch !== undefined && !optionHasDish(option, batch.dishId)
    const dropped = leaves ? [{ date: meal.date, meal: meal.meal }] : []
    const here = (item: { date: string; meal: string }) => item.date === meal.date && item.meal === meal.meal
    // Lo que había, para «Deshacer» exacto.
    const before = {
      house: week.records.choices.find(here),
      persons: week.records.personChoices.filter(here),
    }
    const notes = bringNotes({
      target: meal,
      source,
      today,
      userId,
      people: week.people,
      batchDishId: batch?.dishId,
      dishes: week.dishes,
    }).filter((note) => note.kind === 'batch')

    setSaving(true)
    setError(null)
    setBusyKey(mealKey(meal))
    const result = await bringMeal(householdId, {
      date: meal.date,
      meal: meal.meal,
      fromDate: source.date,
      optionId: option.id,
      userId,
      leavesBatch: leaves,
    })
    setSaving(false)
    setBusyKey(null)
    if (result.error) {
      setError(result.error.message)
      // Si ya se ha cerrado la hoja, se dice en el aviso.
      if (!isOpen.current) setNotice({ text: result.error.message })
      return
    }
    close()
    const side = sideOf(source.date, meal.date)
    const change = { date: meal.date, meal: meal.meal, optionId: option.id, fromDate: source.date }
    animate({ key: mealKey(meal), outDir: opposite(side), inDir: side, scope: userId ?? 'house', delayed: true }, () => {
      update(week.monday, (records) => {
        if (userId !== null) return applyPersonChoices(records, [{ ...change, userId }])
        const next = applyChoiceChanges(records, [change], dropped)
        return { ...next, personChoices: next.personChoices.filter((item) => !here(item)) }
      })
      const name = userId !== null && week.people.length > 1 ? (week.people.find((item) => item.userId === userId)?.name ?? null) : null
      const text = [broughtNotice(meal.date, today, source.date, name), ...notes.map((note) => note.text)].join(' ')
      setNotice({ text, animated: true, undo: () => void restore(week, meal, userId, before, side, leaves) })
    })
  }

  const restore = async (
    week: PlanWeek,
    meal: PlannedMeal,
    userId: string | null,
    before: { house: PlanRecords['choices'][number] | undefined; persons: PlanRecords['personChoices'] },
    side: 'left' | 'right',
    leftBatch: boolean,
  ) => {
    if (!householdId) return
    setNotice(null)
    setBusyKey(mealKey(meal))
    const at = { date: meal.date, meal: meal.meal }
    const house = { ...at, optionId: before.house?.optionId ?? null, fromDate: before.house?.fromDate }
    const persons =
      userId === null
        ? before.persons.map((item) => ({ ...item }))
        : [before.persons.find((item) => item.userId === userId) ?? { ...at, userId, optionId: null }]
    let failed = userId === null ? (await savePlan(householdId, [house], [])).error : null
    if (!failed && persons.length > 0) failed = (await setPersonChoices(householdId, persons)).error
    setBusyKey(null)
    if (failed) {
      setNotice({ text: failed.message })
      reload()
      return
    }
    animate({ key: mealKey(meal), outDir: side, inDir: opposite(side), scope: userId ?? 'house', delayed: false }, () => {
      update(week.monday, (records) =>
        applyPersonChoices(userId === null ? applyChoiceChanges(records, [house], []) : records, persons),
      )
      setNotice({ text: 'Vuelve a como estaba.' + (leftBatch ? ' La comida no vuelve a su tanda.' : ''), animated: true })
    })
  }

  // «Volver a «…»»: solo quita lo traído. `userId` null = lo de la casa (a medias, solo lo de quien mira).
  const revert = async (meal: PlannedMeal, userId: string | null, scope: Exclude<BringScope, null>) => {
    if (!current || !householdId || busyKey) return
    const week = current
    const at = { date: meal.date, meal: meal.meal }
    const onlyMine = userId === null && scope === 'mine' && viewerId !== undefined
    const person = onlyMine ? viewerId : userId
    const from = (userId === null ? meal.option : meal.personOptions[userId])?.broughtFrom
    if (!from) return
    const optionId = onlyMine ? (meal.defaultOption?.id ?? null) : null
    setNotice(null)
    setBusyKey(mealKey(meal))
    const result = person
      ? await setPersonChoices(householdId, [{ ...at, userId: person, optionId }])
      : await savePlan(householdId, [{ ...at, optionId: null }], [])
    setBusyKey(null)
    if (result.error) {
      setNotice({ text: result.error.message })
      return
    }
    const side = sideOf(from, meal.date)
    animate({ key: mealKey(meal), outDir: side, inDir: opposite(side), scope: person ?? 'house', delayed: false }, () =>
      update(week.monday, (records) =>
        person
          ? applyPersonChoices(records, [{ ...at, userId: person, optionId }])
          : applyChoiceChanges(records, [{ ...at, optionId: null }], []),
      ),
    )
  }

  return { sheet, saving, error, busyKey, swap, open, close, bring, revert }
}
