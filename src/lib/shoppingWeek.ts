import { LOAD_FAILED } from '@/lib/catalogErrors'
import { addDays } from '@/lib/dates'
import { fetchDiet, fetchDiets } from '@/lib/diets'
import { fetchDishes } from '@/lib/dishes'
import { fetchFoodPresence, type FoodPresence } from '@/lib/foodPresence'
import { fetchExtraMeals } from '@/lib/extraMealsApi'
import { fetchFoods } from '@/lib/foods'
import { fetchFoodSwaps } from '@/lib/foodSwaps'
import { fetchMembers } from '@/lib/household'
import { fetchMealAdditions } from '@/lib/mealAdditions'
import { fetchMealConfirmations } from '@/lib/mealLogs'
import { fetchPlanRange } from '@/lib/plan'
import { relevantDietIds } from '@/lib/planResolve'
import { listRange, type ListRange, type ListScope } from '@/lib/shoppingRange'
import { fetchTargetPeriods } from '@/lib/targetPeriods'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity } from '@/lib/activity'
import { fetchMeasurements, fetchProfiles } from '@/lib/profiles'
import { failure, type Result } from '@/lib/result'
import { fetchShoppingExtras } from '@/lib/shoppingExtrasData'
import { fetchShoppingSkips, type ShoppingSkip } from '@/lib/shoppingSkips'
import type { ShoppingExtra } from '@/lib/shoppingExtras'
import { fetchStock, fetchListPurchases, type StockItem, type WeekPurchase } from '@/lib/stock'
import { asDropped } from '@/lib/compensationNeeds'
import { fetchCompensations } from '@/lib/compensationData'
import { buildDayView, type DayView } from '@/lib/dayView'
import type { DayData } from '@/lib/today'

export type ShoppingStatic = {
  monday: string
  scope: ListScope
  range: ListRange
  data: DayData
  views: Array<{ date: string; view: DayView }>
}
export type ShoppingStock = { stock: StockItem[]; purchases: WeekPurchase[]; presence: Map<string, FoodPresence>; extras: ShoppingExtra[]; skips: ShoppingSkip[] }

async function loadDietRange(householdId: string, monday: string, today: string, scope: ListScope) {
  const { data: diets } = await fetchDiets(householdId)
  if (!diets) return null
  const range = listRange(diets, monday, today, scope)
  const ids = [...new Set(range.mondays.flatMap((m) => relevantDietIds(diets, m)))]
  const [plan, confirmations, additions, extraMeals, swaps, compensations, ...details] = await Promise.all([
    fetchPlanRange(householdId, monday, range.end),
    // Solo hoy: la lista no mira días pasados y los futuros aún no se pueden apuntar.
    fetchMealConfirmations(householdId, today, today),
    // Un batido movido cambia a qué comida sustituye (fase 46). Si falla, la lista sale con el plan.
    fetchMealAdditions(householdId, today, range.end),
    // Las puntuales con alimentos de casa pendientes entran en la lista. Si falla, la lista sale con el plan.
    fetchExtraMeals(householdId, today, range.end),
    // Sin ellos, la lista pide lo que dice la dieta.
    fetchFoodSwaps(householdId),
    // Aligerar solo deja sobras: la lista pide las cantidades nuevas, nunca más.
    fetchCompensations(householdId, today, range.end),
    ...ids.map((id) => fetchDiet(id)),
  ])
  return { diets, range, plan, confirmations, additions, extraMeals, swaps, compensations, details }
}

// Lo que no cambia al marcar compras: la casa, los catálogos, las dietas, el plan de los días de la lista
// (de la semana, o hasta el final de la vuelta de rotación) y las comidas de hoy ya apuntadas.
export async function loadShoppingStatic(
  householdId: string,
  monday: string,
  today: string,
  scope: ListScope,
): Promise<Result<ShoppingStatic>> {
  // Lo que depende de las dietas (hasta qué día llega la lista) sale en cuanto llegan, sin esperar a los catálogos.
  const [members, profiles, measurements, activity, periods, foods, dishes, ranged] = await Promise.all([
    fetchMembers(householdId),
    fetchProfiles(householdId),
    fetchMeasurements(householdId),
    // Si falla, el objetivo cae al nivel de actividad del perfil.
    fetchDailyActivity(householdId, addDays(monday, -ACTIVITY_LOAD_DAYS)),
    fetchTargetPeriods(householdId),
    fetchFoods(householdId, { withHousehold: true }),
    fetchDishes(householdId),
    loadDietRange(householdId, monday, today, scope),
  ])
  if (!members.data || !profiles.data || !measurements.data || !foods.data || !dishes.data || !ranged) {
    return failure(LOAD_FAILED)
  }
  const { diets, range, plan, confirmations, additions, extraMeals, swaps, compensations, details } = ranged
  if (!plan.data || !confirmations.data || !compensations.data || details.some((detail) => detail.error)) return failure(LOAD_FAILED)
  const loaded = details.flatMap((detail) => detail.data ?? [])

  const data: DayData = {
    members: members.data,
    profiles: profiles.data,
    measurements: measurements.data,
    activity: activity.data,
    periods: periods.data ?? [],
    diets,
    dietsById: new Map(loaded.map((diet) => [diet.id, diet])),
    foods: foods.data,
    dishes: dishes.data,
    plan: plan.data,
    confirmations: confirmations.data,
    additions: additions.data ?? [],
    extraMeals: extraMeals.data ?? [],
    // La lista usa el stock aparte (se recarga al marcar sin repetir esto).
    stock: [],
    presence: new Map(),
    swaps: swaps.data ?? [],
    ...compensations.data,
    lightenings: asDropped(compensations.data.lightenings),
  }
  try {
    const views = range.dates.map((date) => ({ date, view: buildDayView(data, date) }))
    return { data: { monday, scope, range, data, views }, error: null }
  } catch {
    return failure(LOAD_FAILED)
  }
}

// Stock actual, compras de esas semanas de compra, «hay / no hay» y lo añadido a mano (el de esas semanas y el
// arrastrado de antes) y lo que esta vez no se compra: lo único que cambia al marcar o desmarcar.
export async function loadShoppingStock(householdId: string, mondays: string[]): Promise<Result<ShoppingStock>> {
  const [stock, purchases, presence, extras, skips] = await Promise.all([
    fetchStock(householdId),
    fetchListPurchases(householdId, mondays),
    fetchFoodPresence(householdId),
    fetchShoppingExtras(householdId, mondays[mondays.length - 1]),
    fetchShoppingSkips(householdId, mondays),
  ])
  if (!stock.data || !purchases.data || !presence.data || !extras.data || !skips.data) return failure(LOAD_FAILED)
  return { data: { stock: stock.data, purchases: purchases.data, presence: presence.data, extras: extras.data, skips: skips.data }, error: null }
}
