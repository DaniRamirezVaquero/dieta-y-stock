import { addDays, daysBetween } from '@/lib/dates'
import type { MealType } from '@/lib/dietLabels'
import {
  batchOptOuts,
  optionHasDish,
  type BatchMeal,
  type CookingBatch,
  type PlanDay,
  type PlannedMeal,
} from '@/lib/planResolve'

// Se puede adelantar la tanda hasta 2 días antes de la primera comida (mismo límite en create_cooking_batch).
export const MAX_COOK_DAYS_AHEAD = 2
export const MIN_BATCH_MEALS = 2

export type BatchDish = { id: string; name: string; batchFriendly: boolean; fridgeDays: number }
export type BatchProposal = { dish: BatchDish; meals: PlannedMeal[]; cookOn: string }
export type BatchSummary = {
  servings: number
  fresh: number
  fridge: number
  freezer: number
  validMeals: PlannedMeal[]
  isStale: boolean
}
export type ChoiceChange = { date: string; meal: MealType; optionId: string | null; fromDate?: string }

// Raciones de una comida. Con el plato de una tanda (`dishId`) no cuentan quienes comen otra opción que no lo lleva.
export function mealServings(meal: PlannedMeal, peopleCount: number, dishId?: string): number {
  const out = new Set([...meal.awayUserIds, ...(dishId ? batchOptOuts(meal, dishId) : [])])
  return Math.max(0, peopleCount - out.size)
}

const allMeals = (days: PlanDay[]): PlannedMeal[] => days.flatMap((day) => day.meals)

// Platos aptos para tanda que se repiten en ≥ 2 comidas de la semana, con raciones y fuera de otra tanda. Solo de
// `today` en adelante: lo que ya pasó no se puede cocinar.
export function proposeBatches(
  days: PlanDay[],
  dishes: Map<string, BatchDish>,
  peopleCount: number,
  today: string,
): BatchProposal[] {
  const byDish = new Map<string, PlannedMeal[]>()
  for (const meal of allMeals(days)) {
    if (meal.date < today || !meal.option || meal.batchId !== null) continue
    const dishIds = new Set(meal.option.items.flatMap((item) => (item.dishId ? [item.dishId] : [])))
    for (const dishId of dishIds) {
      if (!dishes.get(dishId)?.batchFriendly || mealServings(meal, peopleCount, dishId) === 0) continue
      byDish.set(dishId, [...(byDish.get(dishId) ?? []), meal])
    }
  }
  const proposals: BatchProposal[] = []
  for (const [dishId, meals] of byDish) {
    const dish = dishes.get(dishId)
    if (dish && meals.length >= MIN_BATCH_MEALS) proposals.push({ dish, meals, cookOn: meals[0].date })
  }
  return proposals.sort((a, b) => a.cookOn.localeCompare(b.cookOn) || a.dish.name.localeCompare(b.dish.name))
}

export type ServingSplit = Pick<BatchSummary, 'servings' | 'fresh' | 'fridge' | 'freezer'>

export type ServingStorage = 'fresh' | 'fridge' | 'freezer'

// Dónde estará la ración de `mealDate` de una tanda cocinada el `cookOn`. Frontera (una sola, para el plan y para la
// confirmación): con `fridgeDays` = 3 la nevera cubre el día de cocinar y los dos siguientes; al tercero, congelador.
export function storageForServing(cookOn: string, mealDate: string, fridgeDays: number): ServingStorage {
  if (mealDate === cookOn) return 'fresh'
  return daysBetween(cookOn, mealDate) < fridgeDays ? 'fridge' : 'freezer'
}

// Raciones de cada comida según dónde estarán.
export function splitServings(
  meals: PlannedMeal[],
  cookOn: string,
  fridgeDays: number,
  peopleCount: number,
  dishId?: string,
): ServingSplit {
  const stored = { fresh: 0, fridge: 0, freezer: 0 }
  for (const meal of meals) stored[storageForServing(cookOn, meal.date, fridgeDays)] += mealServings(meal, peopleCount, dishId)
  const { fresh, fridge, freezer } = stored
  return { servings: fresh + fridge + freezer, fresh, fridge, freezer }
}

// Solo se cargan las comidas de la semana visible (fetchPlanRecords): una tanda que cruza de semana llega con
// las comidas de esta, y solo se juzga lo que se puede comprobar. Obsoleta = tenía ≥ 2 comidas aquí y ya no
// quedan 2 que lleven el plato.
export function batchSummary(batch: CookingBatch, days: PlanDay[], dish: BatchDish, peopleCount: number): BatchSummary {
  const visible = allMeals(days).filter((meal) => meal.batchId === batch.id)
  const validMeals = visible.filter((meal) => optionHasDish(meal.option, batch.dishId))
  return {
    ...splitServings(validMeals, batch.cookOn, dish.fridgeDays, peopleCount, batch.dishId),
    validMeals,
    isStale: batch.meals.length >= MIN_BATCH_MEALS && validMeals.length < MIN_BATCH_MEALS,
  }
}

// [primera − 2, primera − 1, primera], sin los días que ya pasaron.
export const cookDayOptions = (firstDate: string, today: string): string[] =>
  Array.from({ length: MAX_COOK_DAYS_AHEAD + 1 }, (_, index) => addDays(firstDate, index - MAX_COOK_DAYS_AHEAD)).filter(
    (date) => date >= today,
  )

// Días de cocinar válidos para las comidas marcadas (la primera marcada manda, no la primera de la propuesta)
// y el día elegido, o el primer día válido si el elegido ya no lo es. Sin comidas marcadas, no hay días.
export function cookDaysFor(chosen: BatchMeal[], cookOn: string, today: string): { options: string[]; cookOn: string } {
  if (chosen.length === 0) return { options: [], cookOn }
  const first = chosen.reduce((found, meal) => (meal.date < found ? meal.date : found), chosen[0].date)
  const options = cookDayOptions(first, today)
  return { options, cookOn: options.includes(cookOn) ? cookOn : options[0] }
}

// Comidas de tanda que, con estos cambios de opción, dejan de llevar el plato de su tanda.
export function batchMealsBrokenBy(days: PlanDay[], batches: CookingBatch[], changes: ChoiceChange[]): BatchMeal[] {
  const meals = allMeals(days)
  const broken: BatchMeal[] = []
  for (const change of changes) {
    const meal = meals.find((candidate) => candidate.date === change.date && candidate.meal === change.meal)
    const batch = batches.find((candidate) => candidate.id === meal?.batchId)
    if (!meal || !batch) continue
    const next =
      change.optionId === null
        ? meal.defaultOption
        : meal.slot.options.find((option) => option.id === change.optionId)
    if (!optionHasDish(next ?? null, batch.dishId)) broken.push({ date: change.date, meal: change.meal })
  }
  return broken
}
