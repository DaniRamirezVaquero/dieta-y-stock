import { buildDayView } from '@/lib/dayView'
import { fetchExtraMeals } from '@/lib/extraMealsApi'
import { loadHorizon } from '@/lib/horizonData'
import { fetchMealConfirmations } from '@/lib/mealLogs'
import { fetchFoodSwaps } from '@/lib/foodSwaps'
import { failure, type Result } from '@/lib/result'
import { fetchStock } from '@/lib/stock'
import { candidateFoodIds, computeSurplus, type FoodSurplus } from '@/lib/surplus'
import type { DayData } from '@/lib/today'

export const FIT_NOW_LOAD_FAILED = 'No se ha podido mirar lo que sobra en casa.'

export type FitNowData = { surplus: Map<string, FoodSurplus>; candidates: Set<string> }

// Carga hoy … hoy + 7 como `syncMealNeeds` y le suma el stock, lo confirmado y las comidas puntuales.
export async function fetchFitNowData(householdId: string, today: string): Promise<Result<FitNowData>> {
  try {
    const horizon = await loadHorizon(householdId, today)
    if (!horizon?.profiles || !horizon.measurements) return failure(FIT_NOW_LOAD_FAILED)
    const { dates, profiles, measurements, compensations, additions } = horizon
    const last = dates[dates.length - 1]
    const [stock, confirmations, extraMeals, swaps] = await Promise.all([
      fetchStock(householdId),
      fetchMealConfirmations(householdId, today, last),
      fetchExtraMeals(householdId, today, last),
      fetchFoodSwaps(householdId),
    ])
    // Sin lo añadido o lo confirmado no se sabe qué está reservado.
    if (!stock.data || !confirmations.data || !extraMeals.data || !additions) return failure(FIT_NOW_LOAD_FAILED)

    const data: DayData = {
      ...horizon,
      profiles,
      measurements,
      additions,
      stock: stock.data,
      presence: new Map(),
      confirmations: confirmations.data,
      extraMeals: extraMeals.data,
      swaps: swaps.data ?? [],
      ...compensations,
    }
    const days = dates.map((date) => ({ date, view: buildDayView(data, date) }))
    const foods = days[0].view.catalog.foods
    const surplus = computeSurplus({
      days,
      batches: horizon.plan.batches,
      stock: stock.data,
      additions,
      confirmations: confirmations.data,
      foods,
      swaps: days[0].view.swaps,
      today,
    })
    const candidates = candidateFoodIds(horizon.dietsById.values(), days[0].view.catalog.dishes, additions, extraMeals.data)
    return { data: { surplus, candidates }, error: null }
  } catch {
    return failure(FIT_NOW_LOAD_FAILED)
  }
}
