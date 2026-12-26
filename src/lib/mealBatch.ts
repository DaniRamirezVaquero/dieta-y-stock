import type { StorageLocation } from '@/lib/catalogLabels'
import type { Catalog } from '@/lib/dayPortions'
import type { DayView } from '@/lib/dayView'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { isByEye } from '@/lib/foods'
import type { ConsumptionLine, CookedLeftovers } from '@/lib/mealLogs'
import { storageForServing } from '@/lib/planBatches'
import type { BatchMeal, PlanAway } from '@/lib/planResolve'

// La tanda al confirmar: la primera persona que come de ella la cocina entera (todas las raciones, también la de ahora
// de quien aún no ha confirmado) y se guarda como plato preparado; cada persona que come gasta 1 ración suya.
export type BatchContext = { id: string; dishId: string; cookOn: string; meals: BatchMeal[]; away: PlanAway[] }
export type BatchCook = {
  batchId: string
  dishId: string
  dishName: string
  // Todas las raciones que se cocinan.
  servings: number
  // Quienes comen su ración ahora.
  eaters: string[]
  eatenNow: number
  leftovers: number
  suggested: StorageLocation
  // Issue 244: alimentos que entran en la olla en lugar de los de la receta.
  substitutes?: string[]
}
export type BatchPlan = { cook: BatchCook; servingsOf: Map<string, number> }

const mealIndex = (meal: MealType) => MEAL_ORDER.indexOf(meal)

// Las comidas de la tanda que quedan desde esta (incluida), en orden.
function remainingMeals(batch: BatchContext, date: string, meal: MealType): BatchMeal[] {
  return batch.meals
    .filter((item) => item.date > date || (item.date === date && mealIndex(item.meal) >= mealIndex(meal)))
    .sort((a, b) => a.date.localeCompare(b.date) || mealIndex(a.meal) - mealIndex(b.meal))
}

type PlanBatchInput = {
  batch: BatchContext
  view: DayView
  // Quienes comen ahora una opción con el plato de la tanda.
  eating: string[]
  meal: MealType
  date: string
}

// Raciones de la tanda por persona: 1 por la comida de ahora si come ahora o si según el plan no está
// fuera (ni fuera de la tanda), y 1 por cada comida que queda en la que tampoco. null si no sobraría nada.
export function planBatch({ batch, view, eating, meal, date }: PlanBatchInput): BatchPlan | null {
  const dish = view.catalog.dishes.get(batch.dishId)
  if (!dish) return null
  const meals = remainingMeals(batch, date, meal)
  const isAway = (userId: string, item: BatchMeal) =>
    batch.away.some((away) => away.userId === userId && away.date === item.date && away.meal === item.meal)
  const isNow = (item: BatchMeal) => item.date === date && item.meal === meal
  // Quien hoy cena ligero no gasta ración de esa comida (issue 169).
  const skips = (person: DayView['people'][number], item: BatchMeal) =>
    item.date === date && (person.substituted?.includes(item.meal) ?? false)
  const servingsOf = new Map<string, number>()
  const eaters: string[] = []
  for (const person of view.people) {
    // Quien aún no tiene objetivo también come su ración: el Plan la cuenta igual.
    const userId = person.member.userId
    const eats = eating.includes(userId)
    if (eats) eaters.push(userId)
    const now = eats || (!isAway(userId, { date, meal }) && !skips(person, { date, meal })) ? 1 : 0
    servingsOf.set(userId, now + meals.filter((item) => !isNow(item) && !isAway(userId, item) && !skips(person, item)).length)
  }
  const servings = [...servingsOf.values()].reduce((sum, value) => sum + value, 0)
  const leftovers = servings - eaters.length
  if (leftovers <= 0) return null
  const lastDate = meals.at(-1)?.date ?? date
  return {
    servingsOf,
    cook: {
      batchId: batch.id,
      dishId: dish.id,
      dishName: dish.name,
      servings,
      eaters,
      eatenNow: eaters.length,
      leftovers,
      // La misma frontera que enseña «Plan», contada desde el día de cocinar de la tanda.
      suggested: storageForServing(batch.cookOn, lastDate, dish.fridgeDays) === 'freezer' ? 'freezer' : 'fridge',
    },
  }
}

// La tanda que se manda al confirmar: solo si de verdad sale algún ingrediente suyo de la olla (si todas esas líneas
// se han puesto a 0 no se cocinó, y no hay nada que guardar). Una tanda solo con alimentos «a ojo» no tiene líneas que
// mirar: se guarda siempre.
export function cookedBatch(
  cook: BatchCook | null,
  lines: ConsumptionLine[],
  catalog: Catalog,
  location: StorageLocation,
): CookedLeftovers | null {
  if (!cook) return null
  const cooked = { dishId: cook.dishId, servings: cook.servings, location }
  const foodIds = new Set([
    ...(catalog.dishes.get(cook.dishId)?.ingredients ?? []).map((ingredient) => ingredient.foodId),
    ...(cook.substitutes ?? []),
  ])
  const foods = [...foodIds].flatMap((foodId) => catalog.foods.get(foodId) ?? []).filter((food) => !food.isStaple)
  if (foods.length > 0 && foods.every(isByEye)) return cooked
  const grams = lines.reduce(
    (sum, line) => (!line.userId && 'foodId' in line && foodIds.has(line.foodId) ? sum + line.quantity : sum),
    0,
  )
  return grams > 0 ? cooked : null
}

// La ración que gasta cada persona que come ahora de lo recién cocinado.
export const rationLines = (cook: BatchCook): ConsumptionLine[] =>
  cook.eaters.map((userId) => ({ dishId: cook.dishId, quantity: 1, userId }))
