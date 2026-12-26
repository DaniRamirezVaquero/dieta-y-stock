import { fetchTargetPeriods } from '@/lib/targetPeriods'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity } from '@/lib/activity'
import { fetchCompensations } from '@/lib/compensationData'
import { LOAD_FAILED } from '@/lib/catalogErrors'
import { addDays, mondayOf } from '@/lib/dates'
import { fetchDietsWithDetail } from '@/lib/dietLoad'
import { fetchDishes } from '@/lib/dishes'
import { fetchExtraMeals } from '@/lib/extraMealsApi'
import { fetchFoodExclusions } from '@/lib/foodExclusionsData'
import { fetchFoods } from '@/lib/foods'
import { fetchMembers } from '@/lib/household'
import { buildDayView, type DayView } from '@/lib/dayView'
import { fetchMealAdditions } from '@/lib/mealAdditions'
import { withAutoAway } from '@/lib/mealAutoAway'
import { fetchMealConfirmations, type MealConfirmation } from '@/lib/mealLogs'
import { fetchPlanRange } from '@/lib/plan'
import { relevantDietIds } from '@/lib/planResolve'
import { fetchHouseholdMealTimes, fetchMeasurements, fetchProfiles } from '@/lib/profiles'
import { failure, type Result } from '@/lib/result'
import type { DayData } from '@/lib/today'

export type RangeLoad = {
  views: Array<{ date: string; view: DayView }>
  confirmations: MealConfirmation[]
}

// El menú de cada fecha de `dates` (consecutivas) y lo ya resuelto entre la primera y la última: los registros
// confirmados y los de quien está fuera según el plan, ya en su hora de confirmar a la hora `now`.
// Los catálogos se cargan una vez y el plan, de semanas enteras y de una sola vez; buildDayView filtra por fecha.
export async function loadRange(householdId: string, dates: string[], now: Date = new Date()): Promise<Result<RangeLoad>> {
  const first = dates[0]
  const last = dates[dates.length - 1]
  const mondays = [...new Set(dates.map(mondayOf))]
  const [members, profiles, measurements, activity, periods, diets, foods, dishes, plan, confirmations, additions, extraMeals, mealTimes, compensations, exclusions] = await Promise.all([
    fetchMembers(householdId),
    fetchProfiles(householdId),
    fetchMeasurements(householdId),
    // Si falla, el objetivo cae al nivel de actividad del perfil.
    fetchDailyActivity(householdId, addDays(first, -ACTIVITY_LOAD_DAYS)),
    fetchTargetPeriods(householdId),
    fetchDietsWithDetail(householdId, (all) => mondays.flatMap((monday) => relevantDietIds(all, monday))),
    fetchFoods(householdId),
    fetchDishes(householdId),
    fetchPlanRange(householdId, mondays[0], addDays(mondays[mondays.length - 1], 6)),
    fetchMealConfirmations(householdId, first, last),
    // Si falla, se confirma sin lo añadido (solo suma encima del plan).
    fetchMealAdditions(householdId, first, last),
    // Las comidas puntuales son comidas: sin ellas las medias y la propuesta de kcal salen cortas.
    fetchExtraMeals(householdId, first, last),
    // Si falla, valen las horas por defecto.
    fetchHouseholdMealTimes(householdId),
    fetchCompensations(householdId, first, last),
    fetchFoodExclusions(householdId),
  ])
  if (
    !members.data || !profiles.data || !measurements.data || !diets.data || !foods.data || !dishes.data ||
    !confirmations.data || !compensations.data || !plan.data || !extraMeals.data || !exclusions.data
  ) {
    return failure(LOAD_FAILED)
  }

  if (!diets.data.details) return failure(LOAD_FAILED)
  const dietsById = new Map(diets.data.details.map((diet) => [diet.id, diet]))

  const data: DayData = {
    members: members.data,
    profiles: profiles.data,
    measurements: measurements.data,
    activity: activity.data,
    periods: periods.data ?? [],
    diets: diets.data.diets,
    dietsById,
    foods: foods.data,
    dishes: dishes.data,
    plan: plan.data,
    // Las confirmaciones van aparte y no hace falta el stock.
    confirmations: [],
    stock: [],
    presence: new Map(),
    additions: additions.data ?? [],
    extraMeals: extraMeals.data,
    mealTimes: mealTimes.data ?? new Map(),
    ...compensations.data,
    exclusions: exclusions.data,
  }
  try {
    const views = dates.map((date) => ({ date, view: buildDayView(data, date) }))
    // Las vistas no llevan confirmaciones: las reales se pasan aquí para que manden sobre las derivadas.
    const resolved = views.flatMap(({ date, view }) =>
      withAutoAway({ ...view, confirmations: confirmations.data }, date, now),
    )
    return { data: { views, confirmations: resolved }, error: null }
  } catch {
    return failure(LOAD_FAILED)
  }
}
