import { addDays } from '@/lib/dates'
import { FOOD_PERIOD_DAYS } from '@/lib/foodProgress'
import { loadRange, type RangeLoad } from '@/lib/mealRangeLoad'
import type { Result } from '@/lib/result'

// Los días anteriores a `today` que cubre el periodo más largo (el de 7 días es un subconjunto): vistas con el objetivo de
// cada día y confirmaciones. Sin migración ni RPC: se agrega en el cliente con lo que ya lee `meal_logs`.
export function loadFoodRange(householdId: string, today: string, now: Date = new Date()): Promise<Result<RangeLoad>> {
  const length = FOOD_PERIOD_DAYS.month
  const dates = Array.from({ length }, (_, index) => addDays(today, index - length))
  return loadRange(householdId, dates, now)
}
