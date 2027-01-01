import { withLightDinners, withoutReplaced } from '@/lib/compensationNeeds'
import { LOAD_FAILED } from '@/lib/catalogErrors'
import type { Lightening } from '@/lib/compensationApply'
import { buildDayView } from '@/lib/dayView'
import { loadHorizon } from '@/lib/horizonData'
import { fetchMealConfirmations } from '@/lib/mealLogs'
import { mealNeedsFor, withFoodGrams, type MealNeed } from '@/lib/mealNeeds'
import { shakeDosesFor, shakeMealsFor, withShakes } from '@/lib/mealNeedsShake'
import { failure, type Result } from '@/lib/result'
import { computeNeeds } from '@/lib/shoppingNeeds'
import { markNeedsSynced } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'
import type { DayData } from '@/lib/today'

// Quien guarda lo calculado: la app llama a la RPC con su sesión; el MCP, a la suya de escritura (issue 477).
export type SyncSend = (name: 'sync_meal_needs' | 'sync_shake_doses' | 'sync_meal_defaults', args: Record<string, unknown>) => PromiseLike<{ error: unknown }>

export const appSend: SyncSend = (name, args) => supabase.rpc(name, args as never)

export const NEEDS_SYNC_FAILED = 'No se han podido actualizar los avisos.'

// El nombre de la opción de cada comida (issue 286) no se sube: `meal_needs` no tiene dónde guardarlo y la spec no
// quiere migración ni consultas nuevas. Pero el cálculo que sube las necesidades ya lo sabe, así que se queda en
// memoria de esta sesión y se le pone a lo leído del servidor cuando la comida es la misma (fecha, comida y los
// mismos alimentos y platos: si otra persona cambió el plan y lo subió, el nombre viejo no se pega a lo nuevo).
// Sin sincronización en esta sesión —los primeros segundos al abrir, o si falló— no hay nombre y la fila del
// paquete se queda como antes («Almuerzo · vie 1»); en cuanto la sincronización termina, `useMealNeeds` lo pone
// sin volver a consultar.
let lastComputed: { householdId: string; needs: MealNeed[] } | null = null

const sameIds = (a: string[], b: string[]): boolean => a.length === b.length && a.every((id) => b.includes(id))

export function withOptionNames(householdId: string, needs: MealNeed[]): MealNeed[] {
  if (!lastComputed || lastComputed.householdId !== householdId) return needs
  const computed = lastComputed.needs
  let changed = false
  const named = needs.map((need) => {
    if (need.optionName?.trim()) return need
    const match = computed.find(
      (candidate) =>
        candidate.date === need.date &&
        candidate.meal === need.meal &&
        candidate.optionName?.trim() &&
        sameIds(candidate.foodIds, need.foodIds) &&
        sameIds(candidate.dishIds, need.dishIds),
    )
    if (!match) return need
    changed = true
    return { ...need, optionName: match.optionName }
  })
  return changed ? named : needs
}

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
    data: withOptionNames(
      householdId,
      data.map((row) => ({
        date: row.need_date,
        meal: row.meal,
        foodIds: row.food_ids,
        dishIds: row.dish_ids,
        dinerIds: row.diner_ids,
        foodGrams: toFoodGrams(row.food_grams),
      })),
    ),
    error: null,
  }
}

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
async function syncShakeDoses(send: SyncSend, householdId: string, data: DayData, dates: string[]): Promise<void> {
  try {
    await send('sync_shake_doses', {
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
export async function syncMealNeeds(householdId: string, today: string, send: SyncSend = appSend): Promise<Result<null>> {
  const horizon = await loadHorizon(householdId, today)
  if (!horizon) return failure(NEEDS_SYNC_FAILED)
  const { dates, members, profiles, measurements, activity, periods, diets, foods, dishes, plan, dietsById, additions, compensations, exclusions } = horizon

  // Solo hoy puede estar apuntado. Si falla, se sube como si nadie hubiera comido aún.
  const confirmations = (await fetchMealConfirmations(householdId, today, today)).data ?? []

  const needs = mealNeedsFor({
    dates,
    dietsById,
    diets,
    // Quien cena ligero no pide nada de la cena del plan.
    plan: withoutReplaced(plan, compensations.lightenings),
    catalog: {
      foods: new Map(foods.map((food) => [food.id, food])),
      dishes: new Map(dishes.map((dish) => [dish.id, dish])),
    },
    memberIds: members.map((member) => member.userId),
    additions: additions ?? [],
    exclusions,
    members,
    confirmations,
  })

  // Con perfiles y medidas se calculan los gramos por comida; si falta algo se sube igual, sin cantidades.
  const data: DayData | null =
    profiles && measurements
      ? {
          members,
          profiles,
          measurements,
          activity,
          periods,
          diets,
          dietsById,
          foods,
          dishes,
          plan,
          confirmations: [],
          additions: additions ?? [],
          stock: [],
          presence: new Map(),
          exclusions,
          ...compensations,
        }
      : null
  const eaten = withLightDinners(withoutDroppedMeals(needs, compensations.lightenings), compensations.lightenings)
  const upload = data ? shakesOrNone(gramsOrEmpty(eaten, { ...data, confirmations }, dates, today), data, dates) : eaten
  // Lo calculado se queda en memoria con el nombre de cada opción, que es lo único que no viaja al servidor.
  lastComputed = { householdId, needs: upload }

  const { error } = await send('sync_meal_needs', {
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
  if (data) await syncShakeDoses(send, householdId, data, dates)
  markNeedsSynced()
  return { data: null, error: null }
}
