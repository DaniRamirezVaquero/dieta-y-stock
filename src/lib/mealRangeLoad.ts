import { fetchTargetPeriods } from '@/lib/targetPeriods'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity } from '@/lib/activity'
import { fetchCompensations } from '@/lib/compensationData'
import { LOAD_FAILED } from '@/lib/catalogErrors'
import { addDays, mondayOf } from '@/lib/dates'
import { fetchDiet, fetchDiets, type Diet } from '@/lib/diets'
import { fetchDishes } from '@/lib/dishes'
import { fetchFoods } from '@/lib/foods'
import { fetchMembers } from '@/lib/household'
import { buildDayView, type DayView } from '@/lib/dayView'
import { fetchMealAdditions } from '@/lib/mealAdditions'
import { withAutoAway } from '@/lib/mealAutoAway'
import { fetchMealConfirmations, type MealConfirmation } from '@/lib/mealLogs'
import { fetchPlanRecords } from '@/lib/plan'
import { relevantDietIds, type PlanRecords } from '@/lib/planResolve'
import { fetchHouseholdMealTimes, fetchMeasurements, fetchProfiles } from '@/lib/profiles'
import { failure, type Result } from '@/lib/result'
import type { DayData } from '@/lib/today'

export type RangeLoad = {
  views: Array<{ date: string; view: DayView }>
  confirmations: MealConfirmation[]
}

// El menú de cada fecha de `dates` (consecutivas) y lo ya resuelto entre la primera y la última: los registros
// confirmados y los de quien está fuera según el plan, ya en su hora de confirmar a la hora `now`.
// Los catálogos se cargan una vez y el plan por cada lunes del rango; buildDayView filtra por fecha, así que
// unir las semanas en un solo PlanRecords vale.
export async function loadRange(householdId: string, dates: string[], now: Date = new Date()): Promise<Result<RangeLoad>> {
  const first = dates[0]
  const last = dates[dates.length - 1]
  const mondays = [...new Set(dates.map(mondayOf))]
  const [members, profiles, measurements, activity, periods, diets, foods, dishes, plans, confirmations, additions, mealTimes, compensations] = await Promise.all([
    fetchMembers(householdId),
    fetchProfiles(householdId),
    fetchMeasurements(householdId),
    // Si falla, el objetivo cae al nivel de actividad del perfil.
    fetchDailyActivity(householdId, addDays(first, -ACTIVITY_LOAD_DAYS)),
    fetchTargetPeriods(householdId),
    fetchDiets(householdId),
    fetchFoods(householdId),
    fetchDishes(householdId),
    Promise.all(mondays.map((monday) => fetchPlanRecords(householdId, monday))),
    fetchMealConfirmations(householdId, first, last),
    // Si falla, se confirma sin lo añadido (solo suma encima del plan).
    fetchMealAdditions(householdId, first, last),
    // Si falla, valen las horas por defecto.
    fetchHouseholdMealTimes(householdId),
    fetchCompensations(householdId, first, last),
  ])
  if (
    !members.data || !profiles.data || !measurements.data || !diets.data || !foods.data || !dishes.data ||
    !confirmations.data || !compensations.data || plans.some((plan) => !plan.data)
  ) {
    return failure(LOAD_FAILED)
  }

  const ids = [...new Set(mondays.flatMap((monday) => relevantDietIds(diets.data, monday)))]
  const details = await Promise.all(ids.map((id) => fetchDiet(id)))
  if (details.some((detail) => detail.error)) return failure(LOAD_FAILED)
  const dietsById = new Map<string, Diet>(details.flatMap((detail) => (detail.data ? [[detail.data.id, detail.data] as const] : [])))

  const plan: PlanRecords = {
    choices: plans.flatMap((item) => item.data?.choices ?? []),
    personChoices: plans.flatMap((item) => item.data?.personChoices ?? []),
    away: plans.flatMap((item) => item.data?.away ?? []),
    batches: plans.flatMap((item) => item.data?.batches ?? []),
  }
  const data: DayData = {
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
    // Las confirmaciones van aparte y no hace falta el stock.
    confirmations: [],
    stock: [],
    presence: new Map(),
    additions: additions.data ?? [],
    mealTimes: mealTimes.data ?? new Map(),
    ...compensations.data,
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
