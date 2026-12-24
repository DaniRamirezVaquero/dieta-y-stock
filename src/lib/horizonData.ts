import { ACTIVITY_LOAD_DAYS, fetchDailyActivity } from '@/lib/activity'
import { fetchCompensations } from '@/lib/compensationData'
import { addDays, mondayOf } from '@/lib/dates'
import { dietIdsForDay } from '@/lib/dayMenu'
import { fetchDiet, fetchDiets, type Diet } from '@/lib/diets'
import { fetchDishes } from '@/lib/dishes'
import { fetchFoods } from '@/lib/foods'
import { fetchMembers } from '@/lib/household'
import { fetchMealAdditions } from '@/lib/mealAdditions'
import { horizonDates, NEEDS_HORIZON_DAYS } from '@/lib/mealNeeds'
import { fetchPlanRecords } from '@/lib/plan'
import type { PlanRecords } from '@/lib/planResolve'
import { fetchMeasurements, fetchProfiles } from '@/lib/profiles'
import { fetchTargetPeriods } from '@/lib/targetPeriods'

// Lo que hace falta para calcular hoy … hoy + 7: lo usan los avisos (`mealNeedsSync`) y lo que sobra (`fitNowData`).

// Une los registros de dos semanas (o una, si hoy y hoy + 7 caen en la misma).
const mergePlans = (parts: PlanRecords[]): PlanRecords => ({
  choices: parts.flatMap((part) => part.choices),
  personChoices: parts.flatMap((part) => part.personChoices),
  away: parts.flatMap((part) => part.away),
  batches: [...new Map(parts.flatMap((part) => part.batches).map((batch) => [batch.id, batch])).values()],
})

// null si falta algo imprescindible. Perfiles y medidas pueden fallar (null): los avisos siguen sin cantidades.
export async function loadHorizon(householdId: string, today: string) {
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
  if (!members.data || !diets.data || !foods.data || !dishes.data || !compensations.data) return null
  const planParts = plans.flatMap((plan) => (plan.data ? [plan.data] : []))
  if (planParts.length !== plans.length) return null

  const dietIds = [...new Set(dates.flatMap((date) => dietIdsForDay(diets.data, date)))]
  const details = await Promise.all(dietIds.map((id) => fetchDiet(id)))
  if (details.some((detail) => detail.error)) return null
  const loaded = details.flatMap((detail): Diet[] => (detail.data ? [detail.data] : []))

  return {
    dates,
    members: members.data,
    profiles: profiles.data,
    measurements: measurements.data,
    activity: activity.data,
    periods: periods.data ?? [],
    diets: diets.data,
    dietsById: new Map(loaded.map((diet) => [diet.id, diet])),
    foods: foods.data,
    dishes: dishes.data,
    plan: mergePlans(planParts),
    additions: additions.data,
    compensations: compensations.data,
  }
}
