import { addDays, isoWeekday } from '@/lib/dates'
import { chosenOption, dietForMeal, slotFor, withBrought } from '@/lib/dayMenu'
import { MEAL_ORDER, type MealType, type Weekday } from '@/lib/dietLabels'
import { rotationOption } from '@/lib/planRotation'
import { type Diet, type DietOption, type DietSlot, type DietSummary } from '@/lib/diets'

const DAYS_PER_WEEK = 7

export { relevantDietIds } from '@/lib/dayMenu'

// `fromDate`: traída de ese día (#453).
export type PlanChoice = { date: string; meal: MealType; optionId: string; fromDate?: string }
// Lo que come una persona en lugar de la opción de la casa (fase 25).
export type PersonChoice = { date: string; meal: MealType; userId: string; optionId: string; fromDate?: string }
export type PlanAway = { date: string; meal: MealType; userId: string }
export type BatchMeal = { date: string; meal: MealType }
export type CookingBatch = { id: string; dishId: string; cookOn: string; meals: BatchMeal[] }
export type PlanRecords = {
  choices: PlanChoice[]
  personChoices: PersonChoice[]
  away: PlanAway[]
  batches: CookingBatch[]
  // Lo que cubren las reglas semanales, también lo anulado: solo para decir de dónde sale un «fuera».
  ruleAway?: PlanAway[]
}

export type PlannedMeal = {
  date: string
  meal: MealType
  diet: DietSummary
  slot: DietSlot
  option: DietOption | null // null = comida libre
  defaultOption: DietOption | null // lo que se come sin elección guardada: la del turno (fase 33) o la primera
  isDefault: boolean // sin elección guardada (lo del turno) o con una que ya no es de este bloque
  fromPreviousDiet: boolean // la sirve una dieta anterior un día en que empieza otra
  awayUserIds: string[]
  batchId: string | null
  // Por persona, solo las que son de este bloque y distintas de la de la casa.
  personOptions: Record<string, DietOption>
}
export type PlanDay = { date: string; weekday: Weekday; meals: PlannedMeal[] }

export const weekDates = (monday: string): string[] =>
  Array.from({ length: DAYS_PER_WEEK }, (_, index) => addDays(monday, index))

const mealKey = (date: string, meal: MealType) => `${date}|${meal}`

export const optionHasDish = (option: DietOption | null, dishId: string): boolean =>
  option?.items.some((item) => item.dishId === dishId) ?? false

// La del turno no se guarda: se guarda la ausencia de elección.
export const choiceIdFor = (meal: Pick<PlannedMeal, 'defaultOption'>, optionId: string): string | null =>
  optionId === meal.defaultOption?.id ? null : optionId

// Quién sale de la tanda en esa comida: su opción personal no lleva el plato de la tanda.
export function batchOptOuts(meal: PlannedMeal, dishId: string): string[] {
  return Object.entries(meal.personOptions)
    .filter(([, option]) => !optionHasDish(option, dishId))
    .map(([userId]) => userId)
}

export function resolveWeek(monday: string, diets: Diet[], records: PlanRecords): PlanDay[] {
  const chosen = new Map(records.choices.map((choice) => [mealKey(choice.date, choice.meal), choice]))
  const personal = new Map<string, PersonChoice[]>()
  for (const choice of records.personChoices) {
    const key = mealKey(choice.date, choice.meal)
    personal.set(key, [...(personal.get(key) ?? []), choice])
  }
  const away = new Map<string, string[]>()
  for (const entry of records.away) {
    const key = mealKey(entry.date, entry.meal)
    away.set(key, [...(away.get(key) ?? []), entry.userId])
  }
  const batchOf = new Map<string, string>()
  for (const batch of records.batches) {
    for (const meal of batch.meals) batchOf.set(mealKey(meal.date, meal.meal), batch.id)
  }

  return weekDates(monday).map((date) => {
    const meals: PlannedMeal[] = []
    for (const meal of MEAL_ORDER) {
      const diet = dietForMeal(diets, date, meal)
      const slot = diet ? slotFor(diet, date, meal) : null
      if (!diet || !slot) continue
      const key = mealKey(date, meal)
      const saved = slot.isFree ? undefined : chosenOption(slot, chosen.get(key), diets)
      const defaultOption = slot.isFree ? null : rotationOption(slot, diet.startsOn, date)
      const option = slot.isFree ? null : (saved ?? defaultOption)
      const personOptions = Object.fromEntries(
        (option ? (personal.get(key) ?? []) : []).flatMap((choice) => {
          const own = chosenOption(slot, choice, diets)
          return own && own.id !== option?.id ? [[choice.userId, own] as const] : []
        }),
      )
      meals.push({
        date,
        meal,
        diet,
        slot: saved ? withBrought(slot, saved) : slot,
        option,
        defaultOption,
        isDefault: !saved,
        fromPreviousDiet: diets.some((other) => other.startsOn === date && other.id !== diet.id),
        awayUserIds: away.get(key) ?? [],
        batchId: batchOf.get(key) ?? null,
        personOptions,
      })
    }
    return { date, weekday: isoWeekday(date), meals }
  })
}
