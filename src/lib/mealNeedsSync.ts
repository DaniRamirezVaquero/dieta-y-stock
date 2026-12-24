import { fetchTargetPeriods } from '@/lib/targetPeriods'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity } from '@/lib/activity'
import { fetchCompensations } from '@/lib/compensationData'
import { withLightDinners, withoutReplaced } from '@/lib/compensationNeeds'
import { LOAD_FAILED } from '@/lib/catalogErrors'
import type { Lightening } from '@/lib/compensationApply'
import { addDays, mondayOf } from '@/lib/dates'
import { dietIdsForDay } from '@/lib/dayMenu'
import { buildDayView } from '@/lib/dayView'
import { fetchDiet, fetchDiets, type Diet } from '@/lib/diets'
import { fetchDishes } from '@/lib/dishes'
import { fetchFoods } from '@/lib/foods'
import { fetchMembers } from '@/lib/household'
import { fetchMealAdditions } from '@/lib/mealAdditions'
import { horizonDates, mealNeedsFor, NEEDS_HORIZON_DAYS, withFoodGrams, type MealNeed } from '@/lib/mealNeeds'
import { shakeDosesFor, shakeMealsFor, withShakes } from '@/lib/mealNeedsShake'
import { fetchPlanRecords } from '@/lib/plan'
import type { PlanRecords } from '@/lib/planResolve'
import { fetchMeasurements, fetchProfiles } from '@/lib/profiles'
import { failure, type Result } from '@/lib/result'
import { computeNeeds } from '@/lib/shoppingNeeds'
import { supabase } from '@/lib/supabase'
import type { DayData } from '@/lib/today'

export const NEEDS_SYNC_FAILED = 'No se han podido actualizar los avisos.'

// food_grams viene como JSON libre: solo valen los números finitos > 0; cualquier otra cosa es «no se sabe».
export function toFoodGrams(json: unknown): Record<string, number> {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return {}
  return Object.fromEntries(
    Object.entries(json).filter(([, grams]) => typeof grams === 'number' && Number.isFinite(grams) && grams > 0),
  ) as Record<string, number>
}

// Lo que la casa subió para esas fechas (ambas incluidas). La RLS deja leerlo a cualquier miembro.
export async function fetchMealNeeds(householdId: string, from: string, to: string): Promise<Result<MealNeed[]>> {
  const { data, error } = await supabase
    .from('meal_needs')
    .select('need_date, meal, food_ids, dish_ids, diner_ids, food_grams')
    .eq('household_id', householdId)
    .gte('need_date', from)
    .lte('need_date', to)
  if (error) return failure(LOAD_FAILED)
  return {
    data: data.map((row) => ({
      date: row.need_date,
      meal: row.meal,
      foodIds: row.food_ids,
      dishIds: row.dish_ids,
      dinerIds: row.diner_ids,
      foodGrams: toFoodGrams(row.food_grams),
    })),
    error: null,
  }
}

// Une los registros de dos semanas (o una, si hoy y hoy + 7 caen en la misma).
const mergePlans = (parts: PlanRecords[]): PlanRecords => ({
  choices: parts.flatMap((part) => part.choices),
  personChoices: parts.flatMap((part) => part.personChoices),
  away: parts.flatMap((part) => part.away),
  batches: [...new Map(parts.flatMap((part) => part.batches).map((batch) => [batch.id, batch])).values()],
})

// Gramos por alimento de cada comida (el motor de la compra, con todos los que comen). Si algo lanza, sin cantidades.
function gramsOrEmpty(needs: MealNeed[], data: DayData, dates: string[], today: string): MealNeed[] {
  try {
    const days = dates.map((date) => ({ date, view: buildDayView(data, date) }))
    const result = computeNeeds({ days, batches: data.plan.batches, prepared: new Map(), today })
    return withFoodGrams(needs, result.needs, data.plan.batches)
  } catch {
    return needs
  }
}

// En qué comida va cada batido. Si algo lanza, se sube sin ellos: no hay aviso del batido.
function shakesOrNone(needs: MealNeed[], data: DayData, dates: string[]): MealNeed[] {
  try {
    return withShakes(needs, shakeMealsFor(data, dates))
  } catch {
    return needs
  }
}

// Sin las dosis el aviso del batido sale sin «Tomado»: un fallo aquí no es un fallo de la sincronización.
async function syncShakeDoses(householdId: string, data: DayData, dates: string[]): Promise<void> {
  try {
    await supabase.rpc('sync_shake_doses', {
      hid: householdId,
      from_date: dates[0],
      to_date: dates[dates.length - 1],
      doses: shakeDosesFor(data, dates),
    })
  } catch {
    // Se reintenta en la siguiente sincronización.
  }
}

// Una comida que se ha quitado al aligerar a todos sus comensales ya no pide cocinar ni sacar nada.
export function withoutDroppedMeals(needs: MealNeed[], lightenings: Lightening[]): MealNeed[] {
  const dropped = (need: MealNeed, userId: string) =>
    lightenings.some(
      (item) => item.userId === userId && item.date === need.date && item.meals.some((meal) => meal.meal === need.meal && meal.dropped),
    )
  return needs.map((need) =>
    need.dinerIds.length > 0 && need.dinerIds.every((userId) => dropped(need, userId))
      ? { ...need, foodIds: [], dishIds: [], foodGrams: {} }
      : need,
  )
}

// Calcula qué lleva cada comida de hoy … hoy + 7 y lo sube. El servidor lo cruza con el stock en el momento del envío.
export async function syncMealNeeds(householdId: string, today: string): Promise<Result<null>> {
  const dates = horizonDates(today)
  const mondays = [...new Set([mondayOf(today), mondayOf(addDays(today, NEEDS_HORIZON_DAYS))])]
  const [members, profiles, measurements, activity, periods, diets, foods, dishes, plans, additions, compensations] = await Promise.all([
    fetchMembers(householdId),
    fetchProfiles(householdId),
    fetchMeasurements(householdId),
    fetchDailyActivity(householdId, addDays(today, -ACTIVITY_LOAD_DAYS)),
    fetchTargetPeriods(householdId),
    fetchDiets(householdId),
    fetchFoods(householdId),
    fetchDishes(householdId),
    Promise.all(mondays.map((monday) => fetchPlanRecords(householdId, monday))),
    // Un batido movido cambia qué comida sustituye, y con ello las cantidades (fase 46).
    fetchMealAdditions(householdId, dates[0], dates[dates.length - 1]),
    fetchCompensations(householdId, dates[0], dates[dates.length - 1]),
  ])
  if (!members.data || !diets.data || !foods.data || !dishes.data || !compensations.data) return failure(NEEDS_SYNC_FAILED)
  const planParts = plans.flatMap((plan) => (plan.data ? [plan.data] : []))
  if (planParts.length !== plans.length) return failure(NEEDS_SYNC_FAILED)

  const dietIds = [...new Set(dates.flatMap((date) => dietIdsForDay(diets.data, date)))]
  const details = await Promise.all(dietIds.map((id) => fetchDiet(id)))
  if (details.some((detail) => detail.error)) return failure(NEEDS_SYNC_FAILED)
  const loaded = details.flatMap((detail): Diet[] => (detail.data ? [detail.data] : []))

  const plan = mergePlans(planParts)
  const dietsById = new Map(loaded.map((diet) => [diet.id, diet]))
  const needs = mealNeedsFor({
    dates,
    dietsById,
    diets: diets.data,
    // Quien cena ligero no pide nada de la cena del plan.
    plan: withoutReplaced(plan, compensations.data.lightenings),
    catalog: {
      foods: new Map(foods.data.map((food) => [food.id, food])),
      dishes: new Map(dishes.data.map((dish) => [dish.id, dish])),
    },
    memberIds: members.data.map((member) => member.userId),
  })

  // Con perfiles y medidas se calculan los gramos por comida; si falta algo se sube igual, sin cantidades.
  const data: DayData | null =
    profiles.data && measurements.data
      ? {
          members: members.data,
          profiles: profiles.data,
          measurements: measurements.data,
          activity: activity.data,
          periods: periods.data ?? [],
          diets: diets.data,
          dietsById,
          foods: foods.data,
          dishes: dishes.data,
          plan,
          confirmations: [],
          additions: additions.data ?? [],
          stock: [],
          presence: new Map(),
          ...compensations.data,
        }
      : null
  const eaten = withLightDinners(withoutDroppedMeals(needs, compensations.data.lightenings), compensations.data.lightenings)
  const upload = data ? shakesOrNone(gramsOrEmpty(eaten, data, dates, today), data, dates) : eaten

  const { error } = await supabase.rpc('sync_meal_needs', {
    hid: householdId,
    from_date: dates[0],
    to_date: dates[dates.length - 1],
    needs: upload.map((need) => ({
      date: need.date,
      meal: need.meal,
      food_ids: need.foodIds,
      dish_ids: need.dishIds,
      diner_ids: need.dinerIds,
      food_grams: need.foodGrams,
      shake_user_ids: need.shakeUserIds ?? [],
    })),
  })
  if (error) return failure(NEEDS_SYNC_FAILED)
  if (data) await syncShakeDoses(householdId, data, dates)
  return { data: null, error: null }
}
