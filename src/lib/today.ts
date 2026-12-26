import type { Lightening } from '@/lib/compensationApply'
import { fetchCompensations, fetchLightDinnerIds } from '@/lib/compensationData'
import type { CompensationRecord } from '@/lib/compensationRecord'
import { addDays, mondayOf } from '@/lib/dates'
import { dietIdsForDay } from '@/lib/dayMenu'
import { fetchDietsWithDetail } from '@/lib/dietLoad'
import type { Diet, DietSummary } from '@/lib/diets'
import { fetchDishes, type Dish } from '@/lib/dishes'
import { fetchFoods, type Food } from '@/lib/foods'
import { fetchExtraMeals } from '@/lib/extraMealsApi'
import type { ExtraMeal } from '@/lib/extraMeals'
import { fetchMembers, type Member } from '@/lib/household'
import { fetchMealAdditions, type MealAddition } from '@/lib/mealAdditions'
import { fetchMealConfirmations, type MealConfirmation } from '@/lib/mealLogs'
import { fetchPlanRecords } from '@/lib/plan'
import { fetchFoodPresence, type FoodPresence } from '@/lib/foodPresence'
import type { FoodSwap } from '@/lib/foodEquivalence'
import { fetchFoodSwaps } from '@/lib/foodSwaps'
import type { FoodExclusion } from '@/lib/foodExclusions'
import { fetchFoodExclusions } from '@/lib/foodExclusionsData'
import { fetchStock, type StockItem } from '@/lib/stock'
import type { PlanRecords } from '@/lib/planResolve'
import { fetchTargetPeriods, type TargetPeriod } from '@/lib/targetPeriods'
import { ACTIVITY_LOAD_DAYS, fetchDailyActivity, type DailyActivity } from '@/lib/activity'
import type { MealTimes } from '@/lib/mealSchedule'
import { fetchHouseholdMealTimes, fetchMeasurements, fetchProfiles, type Measurement, type Profile } from '@/lib/profiles'
import { failure, type Result } from '@/lib/result'

export const DAY_LOAD_FAILED = 'No se ha podido cargar el día. Inténtalo de nuevo.'

export type DayData = {
  members: Member[]
  profiles: Profile[]
  measurements: Measurement[]
  // Actividad de Health Connect de los últimos 30 días (fase 12a); vacía si no carga.
  // null = la actividad no se pudo cargar.
  activity: DailyActivity[] | null
  // Etapas del objetivo (fase 62); opcional: sin ellas vale el perfil, y si no cargan «Hoy» no se cae.
  periods?: TargetPeriod[]
  diets: DietSummary[]
  dietsById: Map<string, Diet>
  foods: Food[]
  dishes: Dish[]
  // Lo planificado (fase 6): opción elegida y quién come fuera. Viene la semana entera del día.
  plan: PlanRecords
  // Envases con cantidad (fase 7): de ahí salen los avisos de abiertos y de platos preparados.
  stock: StockItem[]
  // «Hay / no hay» de los alimentos a ojo sin envases (fase 11): de ahí sale «Se acabó» al confirmar.
  presence: Map<string, FoodPresence>
  // Comidas del día ya confirmadas (fase 9).
  confirmations: MealConfirmation[]
  // Lo añadido a las comidas del día (fase 36 C); opcional para no obligar a quien arma un DayData a mano.
  additions?: MealAddition[]
  // Comidas puntuales del día (fase 48); opcional: sin ellas «Hoy» sale como antes, y si no cargan no se cae.
  extraMeals?: ExtraMeal[]
  // El horario de cada persona: de él sale cuándo cuenta lo suyo. Sin él (o sin su fila), las horas por defecto.
  mealTimes?: ReadonlyMap<string, MealTimes>
  swaps?: FoodSwap[]
  // Lo que cada persona no come (issue 244).
  exclusions?: FoodExclusion[]
  // Aligerados (issue 108): el estado propio y las cantidades aplicadas de toda la casa.
  records?: CompensationRecord[]
  lightenings?: Lightening[]
  // Opciones propias de la casa marcadas como cena ligera (issue 169).
  lightDinnerIds?: string[]
}

// Todo lo que hace falta para calcular un día: la casa, sus catálogos y el detalle de las dietas vigentes.
export async function fetchDayData(householdId: string, date: string): Promise<Result<DayData>> {
  const [members, profiles, measurements, activity, periods, diets, foods, dishes, plan, stock, presence, confirmations, additions, extraMeals, mealTimes, swaps, compensations, lightDinners, exclusions] = await Promise.all([
    fetchMembers(householdId),
    fetchProfiles(householdId),
    fetchMeasurements(householdId),
    fetchDailyActivity(householdId, addDays(date, -ACTIVITY_LOAD_DAYS)),
    fetchTargetPeriods(householdId),
    fetchDietsWithDetail(householdId, (all) => dietIdsForDay(all, date)),
    fetchFoods(householdId),
    fetchDishes(householdId),
    fetchPlanRecords(householdId, mondayOf(date)),
    fetchStock(householdId),
    fetchFoodPresence(householdId),
    fetchMealConfirmations(householdId, date, date),
    fetchMealAdditions(householdId, date, date),
    fetchExtraMeals(householdId, date, date),
    // Si falla, valen las horas por defecto.
    fetchHouseholdMealTimes(householdId),
    fetchFoodSwaps(householdId),
    fetchCompensations(householdId, date, date),
    fetchLightDinnerIds(householdId),
    fetchFoodExclusions(householdId),
  ])
  // El stock solo alimenta los avisos, lo añadido solo suma encima del plan y la actividad solo afina el objetivo: si fallan, «Hoy» sigue sin ellos (el objetivo
  // cae al nivel de actividad del perfil).
  if (!members.data || !profiles.data || !measurements.data || !diets.data || !foods.data || !dishes.data || !plan.data || !confirmations.data || !compensations.data || !exclusions.data) {
    return failure(DAY_LOAD_FAILED)
  }

  const loaded = diets.data.details
  if (!loaded) return failure(DAY_LOAD_FAILED)

  return {
    data: {
      members: members.data,
      profiles: profiles.data,
      measurements: measurements.data,
      activity: activity.data,
      periods: periods.data ?? [],
      diets: diets.data.diets,
      dietsById: new Map(loaded.map((diet) => [diet.id, diet])),
      foods: foods.data,
      dishes: dishes.data,
      plan: plan.data,
      stock: stock.data ?? [],
      presence: presence.data ?? new Map(),
      confirmations: confirmations.data,
      additions: additions.data ?? [],
      extraMeals: extraMeals.data ?? [],
      mealTimes: mealTimes.data ?? new Map(),
      // Sin ellas se descuenta lo que pide la dieta.
      swaps: swaps.data ?? [],
      // Sin ellas se apuntaría y compraría lo que alguien no come: por eso un fallo tumba la carga.
      exclusions: exclusions.data,
      // Sin ellas se apuntarían solas las cantidades sin aligerar: por eso un fallo tumba la carga.
      ...compensations.data,
      // Sin ellas se propone desde el stock.
      lightDinnerIds: lightDinners.data ?? [],
    },
    error: null,
  }
}
