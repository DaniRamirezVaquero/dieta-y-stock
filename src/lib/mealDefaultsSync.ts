import { addDays } from '@/lib/dates'
import type { MealType } from '@/lib/dietLabels'
import { buildDayView } from '@/lib/dayView'
import type { BatchContext } from '@/lib/mealBatch'
import { mealDefaults, type DefaultMeal } from '@/lib/mealDefaults'
import type { ConsumptionLine, MealLog } from '@/lib/mealLogs'
import { appSend, type SyncSend } from '@/lib/mealNeedsSync'
import { fetchBatchPlan } from '@/lib/plan'
import { failure, type Result } from '@/lib/result'
import { fetchDayData } from '@/lib/today'

export const DEFAULTS_SYNC_FAILED = 'No se han podido preparar las comidas que se apuntan solas.'

// La app calcula lo que se apuntaría solo de hoy y mañana (el servidor no sabe de raciones) y el servidor lo aplica
// cuando toca. Más horizonte sería cargar más días enteros: no.
export const DEFAULTS_HORIZON_DAYS = 2

// Quien no come de la olla se manda con from_pot false: el servidor lo da por cierto si no viene.
const personPayload = (log: MealLog) => ({
  user_id: log.userId,
  status: log.status,
  from_pot: log.fromPot === true,
  ...(log.macros
    ? {
        kcal: log.macros.kcal,
        protein: log.macros.protein,
        carbs: log.macros.carbs,
        fat: log.macros.fat,
      }
    : {}),
})

const linePayload = (line: ConsumptionLine) => ({
  ...('foodId' in line ? { food_id: line.foodId } : { dish_id: line.dishId }),
  quantity: line.quantity,
  ...(line.userId ? { user_id: line.userId } : {}),
})

const defaultPayload = (item: DefaultMeal) => ({
  date: item.date,
  meal: item.meal,
  people: item.logs.map(personPayload),
  lines: item.lines.map(linePayload),
  cooked: item.cooked
    ? {
        dish_id: item.cooked.dishId,
        servings: item.cooked.servings,
        location: item.cooked.location,
      }
    : null,
  basis: item.basis,
})

export async function syncMealDefaults(householdId: string, today: string, send: SyncSend = appSend): Promise<Result<null>> {
  const dates = Array.from({ length: DEFAULTS_HORIZON_DAYS }, (_, index) => addDays(today, index))
  const days = await Promise.all(dates.map((date) => fetchDayData(householdId, date)))
  if (days.some((day) => !day.data)) return failure(DEFAULTS_SYNC_FAILED)

  const batchPlans = new Map<string, Promise<Result<Omit<BatchContext, 'id' | 'dishId' | 'cookOn'>>>>()
  const defaults: DefaultMeal[] = []
  for (const [index, date] of dates.entries()) {
    const data = days[index].data!
    const view = buildDayView(data, date)
    const batches = new Map<MealType, BatchContext | null>()
    for (const entry of view.menu) {
      const known = view.batches.find((batch) => batch.meals.some((m) => m.date === date && m.meal === entry.meal))
      if (!known) {
        batches.set(entry.meal, null)
        continue
      }
      if (!batchPlans.has(known.id)) batchPlans.set(known.id, fetchBatchPlan(householdId, known.id))
      const plan = await batchPlans.get(known.id)!
      if (!plan.data) return failure(DEFAULTS_SYNC_FAILED)
      batches.set(entry.meal, {
        id: known.id,
        dishId: known.dishId,
        cookOn: known.cookOn,
        ...plan.data,
      })
    }
    defaults.push(...mealDefaults({ view, date, batches }))
  }

  const { error } = await send('sync_meal_defaults', {
    hid: householdId,
    from_date: dates[0],
    to_date: dates[dates.length - 1],
    defaults: defaults.map(defaultPayload),
  })
  return error ? failure(DEFAULTS_SYNC_FAILED) : { data: null, error: null }
}
