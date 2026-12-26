import { useEffect, useMemo, useState } from 'react'
import { projectedDay } from '@/lib/dayProjection'
import type { DayPerson } from '@/lib/dayView'
import { dayClock, todayInMadrid } from '@/lib/dates'
import { parseDecimal } from '@/lib/decimal'
import {
  EXTRA_SIZES,
  draftFromExtra,
  emptyPersonDraft,
  itemsMacros,
  sizeMacros,
  validateExtraDraft,
  type ExtraDraftError,
  type ExtraItem,
  type ExtraMeal,
  type ExtraMealDraft,
  type ExtraPersonDraft,
  type ExtraSize,
  type ExtraSource,
} from '@/lib/extraMeals'
import { saveExtraMeal, type SaveExtraOutcome } from '@/lib/extraMealsApi'
import type { Food } from '@/lib/foods'
import { eatenOn } from '@/lib/freeMealIntake'
import { withAutoAway } from '@/lib/mealAutoAway'
import { draftMacros, EMPTY_DRAFT, isEmptyDraft } from '@/lib/mealEstimateDraft'
import { clearDraft, loadDraft, saveDraft } from '@/lib/mealEstimateStore'
import type { MealTimes } from '@/lib/mealSchedule'
import { addMacros, formatNumber, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import { useDayCutoff } from './useAppNow'
import type { DayState } from './useDayPortions'

export type ReadyDay = Extract<DayState, { status: 'ready' }>

type FormState = {
  name: string
  date: string
  time: string
  away: boolean
  // A quién va la comida, en el orden de la casa.
  selected: string[]
  // El borrador de cada persona de la casa: lo que se deja sin elegir se conserva por si se vuelve.
  people: Record<string, ExtraPersonDraft>
}

const FIVE_MIN = 5
const DEFAULT_GRAMS = 100
const NOON = '12:00'

const pad = (value: number) => String(value).padStart(2, '0')

// La hora de ahora, hacia abajo de cinco en cinco minutos (para «hoy»); otro día arranca al mediodía.
function defaultTime(date: string, today: string, now: Date): string {
  if (date !== today) return NOON
  return `${pad(now.getHours())}:${pad(Math.floor(now.getMinutes() / FIVE_MIN) * FIVE_MIN)}`
}

const defaultSize = (target: Macros | null): ExtraSize | null => (target ? 'normal' : null)
export const extraDraftKey = (userId: string, extraId: string | null): string => `estimate:${userId}:extra-${extraId ?? 'nueva'}`

// El tamaño con el que se guardó una estimación «a ojo» (no se guarda: se reconoce por sus kcal).
function sizeOfSaved(person: ExtraMeal['people'][number], target: Macros | null): ExtraSize | null {
  if (person.source !== 'estimate' || person.estimate?.source !== 'sizes' || !person.macros) return null
  return EXTRA_SIZES.find((size) => sizeMacros(target, size)?.kcal === person.macros?.kcal) ?? null
}

function initialState(day: ReadyDay, date: string, editing: ExtraMeal | null, userId: string | null, today: string, now: Date): FormState {
  const ids = day.people.map((person) => person.member.userId)
  const targets = new Map(day.people.map((person) => [person.member.userId, person.portions?.target ?? null]))
  const people: Record<string, ExtraPersonDraft> = Object.fromEntries(ids.map((id) => [id, emptyPersonDraft(id)]))
  if (editing) {
    const saved = draftFromExtra(editing)
    saved.people.forEach((draft, index) => {
      const size = sizeOfSaved(editing.people[index], targets.get(draft.userId) ?? null)
      people[draft.userId] = { ...draft, size }
    })
    return { name: saved.name, date: saved.date, time: saved.time, away: saved.away, selected: ids.filter((id) => id in people && saved.people.some((item) => item.userId === id)), people }
  }
  // Lo escrito antes de irse a la app de Gemini (puede cerrar la PWA) vuelve en su persona.
  for (const id of ids) {
    const stored = loadDraft(extraDraftKey(id, null))
    if (stored && !isEmptyDraft(stored)) people[id] = { ...people[id], mode: 'estimate', estimate: stored }
  }
  const selected = userId !== null && ids.includes(userId) && ids.length > 1 ? [userId] : ids
  return { name: '', date, time: defaultTime(date, today, now), away: false, selected, people }
}

type Params = {
  householdId: string
  day: ReadyDay
  // El día que se cargó: su plan y sus puntuales son los de la vista previa.
  date: string
  editing: ExtraMeal | null
  userId: string | null
  times: MealTimes
}

// Lo que la persona come según lo escrito ahora: los alimentos que ya tienen gramos válidos, las cifras escritas o el
// tamaño. null si todavía no hay nada que contar.
function personMacros(draft: ExtraPersonDraft, away: boolean, target: Macros | null, foods: ReadonlyMap<string, Macros>): Macros | null {
  if (!away && draft.mode === 'foods') {
    const items: ExtraItem[] = draft.items.flatMap((item) => {
      const grams = parseDecimal(item.grams)
      return grams !== null && grams > 0 && foods.has(item.foodId) ? [{ foodId: item.foodId, grams }] : []
    })
    return itemsMacros(items, foods)
  }
  if (draft.estimate.source !== null) return draftMacros(draft.estimate, null)
  const size = draft.size ?? defaultSize(target)
  return size ? sizeMacros(target, size) : null
}

export type DayPreviewRow = { person: DayPerson; eaten: Macros; planned: Macros; target: Macros }

export function useExtraMealForm({ householdId, day, date: loadedDate, editing, userId, times }: Params) {
  const cutoff = useDayCutoff()
  const [now] = useState(() => dayClock(new Date(), cutoff))
  const today = todayInMadrid(now)
  const [created, setCreated] = useState<Food[]>([])
  const [initial] = useState(() => initialState(day, loadedDate, editing, userId, today, now))
  const [state, setState] = useState(initial)
  const [errors, setErrors] = useState<ExtraDraftError[]>([])
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<SaveExtraOutcome | null>(null)

  const foods = useMemo(() => new Map<string, Food>([...day.catalog.foods, ...created.map((food): [string, Food] => [food.id, food])]), [day.catalog.foods, created])
  const targets = useMemo(() => new Map(day.people.map((person) => [person.member.userId, person.portions?.target ?? null])), [day.people])
  const extraId = editing?.id ?? null

  // El borrador de lo escrito se guarda en el móvil mientras se escribe.
  useEffect(() => {
    for (const [id, draft] of Object.entries(state.people)) {
      if (draft.mode === 'estimate') saveDraft(extraDraftKey(id, extraId), draft.estimate)
    }
  }, [state.people, extraId])

  const update = (change: (current: FormState) => FormState) => {
    setErrors([])
    setSaveError(null)
    setState(change)
  }
  const updatePerson = (id: string, change: (person: ExtraPersonDraft) => ExtraPersonDraft) =>
    update((current) => ({ ...current, people: { ...current.people, [id]: change(current.people[id]) } }))

  const everyone = day.people.map((person) => person.member.userId)
  const effectiveMode = (draft: ExtraPersonDraft): ExtraSource => (state.away ? 'estimate' : draft.mode)
  const selectedDrafts = state.selected.map((id) => state.people[id])

  const buildDraft = (): ExtraMealDraft => ({
    id: extraId,
    name: state.name,
    date: state.date,
    time: state.time,
    away: state.away,
    people: selectedDrafts.map((draft): ExtraPersonDraft => {
      // Solo cuenta lo que se ve: lo otro se queda guardado en pantalla pero no viaja.
      if (effectiveMode(draft) === 'foods') return { ...draft, mode: 'foods', estimate: EMPTY_DRAFT, size: null }
      const written = draft.estimate.source !== null
      return { ...draft, mode: 'estimate', items: [], size: written ? null : (draft.size ?? defaultSize(targets.get(draft.userId) ?? null)) }
    }),
  })

  const submit = async () => {
    if (busy) return
    const result = validateExtraDraft(buildDraft(), { today, foods, targets })
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    setBusy(true)
    setSaveError(null)
    const saved = await saveExtraMeal(householdId, result.input, today)
    setBusy(false)
    if (saved.error) {
      setSaveError(saved.error.message)
      return
    }
    for (const id of everyone) clearDraft(extraDraftKey(id, extraId))
    setOutcome(saved.data)
  }

  // La vista previa del día solo vale para el día que se cargó; con otra fecha no se puede calcular aquí.
  const preview: DayPreviewRow[] = useMemo(() => {
    if (state.date !== loadedDate) return []
    const base = { ...day, extraMeals: (day.extraMeals ?? []).filter((extra) => extra.id !== extraId) }
    const confirmations = withAutoAway(day, loadedDate, now)
    return state.selected.flatMap((id) => {
      const person = day.people.find((item) => item.member.userId === id)
      const target = person?.portions?.target
      if (!person || !target) return []
      const own = personMacros(state.people[id], state.away, target, foods) ?? ZERO_MACROS
      return [
        {
          person,
          target,
          eaten: eatenOn(base, confirmations, loadedDate, now, id) ?? ZERO_MACROS,
          planned: addMacros(projectedDay(base, person, confirmations, loadedDate), own),
        },
      ]
    })
  }, [day, extraId, foods, loadedDate, now, state.away, state.date, state.people, state.selected])

  const dirty = JSON.stringify(state) !== JSON.stringify(initial)

  return {
    dirty,
    today,
    state,
    foods,
    targets,
    errors,
    saveError,
    busy,
    outcome,
    times,
    editing,
    everyone,
    effectiveMode,
    macrosOf: (id: string) => personMacros(state.people[id], state.away, targets.get(id) ?? null, foods),
    preview,
    submit,
    setName: (name: string) => update((current) => ({ ...current, name })),
    setDate: (date: string) => update((current) => ({ ...current, date })),
    setTime: (time: string) => update((current) => ({ ...current, time })),
    setAway: (away: boolean) => update((current) => ({ ...current, away })),
    setSelected: (selected: string[]) => update((current) => ({ ...current, selected })),
    setMode: (id: string, mode: ExtraSource) => updatePerson(id, (person) => ({ ...person, mode })),
    setEstimate: (id: string, estimate: ExtraPersonDraft['estimate']) => updatePerson(id, (person) => ({ ...person, estimate })),
    setSize: (id: string, size: ExtraSize) =>
      updatePerson(id, (person) => ({ ...person, size, estimate: { ...EMPTY_DRAFT, text: person.estimate.text } })),
    addFood: (id: string, foodId: string) =>
      updatePerson(id, (person) => {
        const food = foods.get(foodId)
        if (person.items.some((item) => item.foodId === foodId)) return person
        const unit = food?.units.find((item) => item.id === food.portionUnitId)
        return { ...person, items: [...person.items, { foodId, grams: formatNumber(unit?.grams ?? DEFAULT_GRAMS) }] }
      }),
    setGrams: (id: string, foodId: string, grams: string) =>
      updatePerson(id, (person) => ({ ...person, items: person.items.map((item) => (item.foodId === foodId ? { ...item, grams } : item)) })),
    removeFood: (id: string, foodId: string) =>
      updatePerson(id, (person) => ({ ...person, items: person.items.filter((item) => item.foodId !== foodId) })),
    addCreatedFood: (food: Food) => setCreated((current) => (current.some((item) => item.id === food.id) ? current : [...current, food])),
  }
}

export type ExtraForm = ReturnType<typeof useExtraMealForm>
