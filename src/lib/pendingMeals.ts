import { addDays, mondayOf, todayISO } from '@/lib/dates'
import { buildDayMenu, dietIdsForDay, plannedOption, type MenuEntry } from '@/lib/dayMenu'
import type { MealType } from '@/lib/dietLabels'
import { fetchDiet, fetchDiets, type Diet } from '@/lib/diets'
import { fetchMembers } from '@/lib/household'
import { fetchMealConfirmations, type MealConfirmation } from '@/lib/mealLogs'
import { mealTimeOf, type MealTimes } from '@/lib/mealSchedule'
import { fetchPlanRecords } from '@/lib/plan'
import type { PlanAway, PlanChoice } from '@/lib/planResolve'
import { failure, type Result } from '@/lib/result'

// Se puede confirmar una comida desde 30 min antes de su hora.
export const CONFIRM_EARLY_MIN = 30
// Hasta cuántos días atrás se puede confirmar una comida. Igual que `current_date - 7` en confirm_meal
// (supabase/migrations/20261205130000_meal_person_confirm.sql): si cambias uno, cambia el otro.
export const CONFIRM_MAX_DAYS_BACK = 7
// «Te faltan N comidas»: solo los últimos días.
export const PENDING_LOOKBACK_DAYS = 3
const MINUTES_PER_HOUR = 60
const PENDING_LOAD_FAILED = 'No se han podido cargar las comidas pendientes.'

// `userIds`: quienes aún no han confirmado esa comida.
export type PendingMeal = { date: string; meal: MealType; userIds: string[] }

// Desde qué minuto del día se puede confirmar esa comida: 30 min antes de su hora ese día (laborable o fin de semana)
// en el horario `times`. De quién es el horario:
// - Lo que se deriva para una persona (comida libre que cuenta, «fuera» del plan, batido sin marcar): el suyo, como la
//   auto-confirmación en SQL (hora personal + 2 h).
// - Lo que confirma quien tiene el móvil, aunque sea por toda la casa («He/Hemos comido esto», «¿Cómo fue?», resolver
//   el día): el de quien mira, que es la hora que «Hoy» le pinta.
function openMinutes(date: string, meal: MealType, times: MealTimes): number {
  const [hours, minutes] = mealTimeOf(times, meal, date).split(':').map(Number)
  return Math.max(0, hours * MINUTES_PER_HOUR + minutes - CONFIRM_EARLY_MIN)
}

// «14:00»: desde cuándo se puede confirmar esa comida.
export function confirmFromTime(meal: MealType, date: string, times: MealTimes): string {
  const minutes = openMinutes(date, meal, times)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(Math.floor(minutes / MINUTES_PER_HOUR))}:${pad(minutes % MINUTES_PER_HOUR)}`
}

// Ya llegó la hora de confirmar esa comida: días anteriores, siempre; hoy, desde 30 min antes de su hora;
// mañana, nunca.
export function confirmStarted(date: string, meal: MealType, now: Date, times: MealTimes): boolean {
  const today = todayISO(now)
  if (date !== today) return date < today
  return now.getHours() * MINUTES_PER_HOUR + now.getMinutes() >= openMinutes(date, meal, times)
}

// Se puede confirmar: ya llegó su hora y no han pasado más de CONFIRM_MAX_DAYS_BACK días.
export function isConfirmable(date: string, meal: MealType, now: Date, times: MealTimes): boolean {
  return confirmStarted(date, meal, now, times) && date >= addDays(todayISO(now), -CONFIRM_MAX_DAYS_BACK)
}

// Una comida libre o sin opción no se confirma.
export const needsConfirmation = (entry: MenuEntry): boolean => !entry.isFree && entry.option !== null

const sameMeal = (item: { date: string; meal: MealType }, date: string, meal: MealType) =>
  item.date === date && item.meal === meal

// ¿Tiene esa persona su registro de esa comida?
export const hasLog = (confirmations: MealConfirmation[], date: string, meal: MealType, userId: string): boolean =>
  confirmations.some((item) => sameMeal(item, date, meal) && item.logs.some((log) => log.userId === userId))

// Las comidas que piden confirmación y a quién le falta: quien no tiene registro y no la hace fuera según el plan
// (lo de fuera se resuelve solo, ver mealAutoAway.ts). Una comida sin nadie pendiente no sale.
export function pendingMeals(
  days: Array<{ date: string; menu: MenuEntry[] }>,
  confirmations: MealConfirmation[],
  household: { away: PlanAway[]; memberIds: string[] },
): PendingMeal[] {
  const isAway = (date: string, meal: MealType, userId: string) =>
    household.away.some((item) => sameMeal(item, date, meal) && item.userId === userId)
  return days.flatMap((day) =>
    day.menu.filter(needsConfirmation).flatMap(({ meal }): PendingMeal[] => {
      const userIds = household.memberIds.filter(
        (userId) => !hasLog(confirmations, day.date, meal, userId) && !isAway(day.date, meal, userId),
      )
      return userIds.length > 0 ? [{ date: day.date, meal, userIds }] : []
    }),
  )
}

// Las de una persona; con null, las de toda la casa.
export const pendingOf = (meals: PendingMeal[], userId: string | null): PendingMeal[] =>
  userId === null ? meals : meals.filter((item) => item.userIds.includes(userId))

// Las comidas por confirmar de los PENDING_LOOKBACK_DAYS días anteriores a `today`. Si algo falla, error.
export async function fetchPendingMeals(householdId: string, today: string): Promise<Result<PendingMeal[]>> {
  const dates = Array.from({ length: PENDING_LOOKBACK_DAYS }, (_, index) => addDays(today, index - PENDING_LOOKBACK_DAYS))
  const mondays = [...new Set(dates.map(mondayOf))]
  const [members, diets, plans, confirmations] = await Promise.all([
    fetchMembers(householdId),
    fetchDiets(householdId),
    Promise.all(mondays.map((monday) => fetchPlanRecords(householdId, monday))),
    fetchMealConfirmations(householdId, dates[0], dates[dates.length - 1]),
  ])
  if (!members.data || !diets.data || !confirmations.data || plans.some((plan) => !plan.data)) {
    return failure(PENDING_LOAD_FAILED)
  }

  const ids = [...new Set(dates.flatMap((date) => dietIdsForDay(diets.data, date)))]
  const details = await Promise.all(ids.map((id) => fetchDiet(id)))
  if (details.some((detail) => detail.error)) return failure(PENDING_LOAD_FAILED)
  const dietsById = new Map<string, Diet>(details.flatMap((detail) => (detail.data ? [[detail.data.id, detail.data] as const] : [])))
  const choices: PlanChoice[] = plans.flatMap((plan) => plan.data?.choices ?? [])

  const days = dates.map((date) => ({ date, menu: buildDayMenu(dietsById, diets.data, date, plannedOption(choices, date)) }))
  const household = {
    away: plans.flatMap((plan) => plan.data?.away ?? []),
    memberIds: members.data.map((member) => member.userId),
  }
  return { data: pendingMeals(days, confirmations.data, household), error: null }
}
