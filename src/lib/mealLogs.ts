import { LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import type { StorageLocation } from '@/lib/catalogLabels'
import type { MealType } from '@/lib/dietLabels'
import { parseMealDetail, type MealDetail } from '@/lib/mealDetail'
import type { Macros } from '@/lib/nutrition'
import { failure, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'
import type { Database } from '@/types/database'

export type MealStatus = Database['public']['Enums']['meal_status']
export type AwaySize = Database['public']['Enums']['away_size']
// De dónde salen las cifras de una comida fuera o libre (fase 50): `sizes` = ligera/normal/copiosa (con el texto, si lo hay);
// `agente` = las estimó el agente externo por el MCP (fase 26 A5), sin pasar por Gemini.
export type EstimateSource = 'google' | 'gemini_app' | 'manual' | 'sizes' | 'agente'
// macros null = sin objetivo: no se sabe lo que ha comido.
export type MealLog = {
  userId: string
  status: MealStatus
  awaySize: AwaySize | null
  macros: Macros | null
  // Comió de la olla o de la tanda de la comida: nadie más la saca del stock, y vuelve al deshacer a la última.
  fromPot?: boolean
  // Lo que la persona escribió al confirmar (para volver a cargarlo al editar); las confirmaciones anteriores no lo tienen.
  detail?: MealDetail
  // Lo que escribió la persona de una comida fuera o libre y de dónde salen sus cifras; sin él, son los tamaños.
  estimate?: { text: string | null; source: EstimateSource }
  // Derivado de un «fuera» del plan (mealAutoAway.ts): no está guardado.
  auto?: true
  // Lo apuntó el servidor solo (fase 32A, `meal_logs.auto_confirmed`): es un registro real, a diferencia de `auto`.
  autoConfirmed?: true
}
// Lo que no había en casa al confirmar: gramos de un alimento o raciones de un plato.
export type MissingLine = { foodId: string | null; dishId: string | null; quantity: number }
// auto: todos sus registros son derivados de ausencias planificadas (fases 22 y 25); no existe en la base de datos.
export type MealConfirmation = { date: string; meal: MealType; missing: MissingLine[]; logs: MealLog[]; auto?: true }
// userId: de quién es la salida; sin él (o null) es «de la comida»: la olla o la tanda.
export type ConsumptionLine = ({ foodId: string; quantity: number } | { dishId: string; quantity: number }) & {
  userId?: string | null
}
export type CookedLeftovers = { dishId: string; servings: number; location: StorageLocation }
export type ConfirmInput = {
  date: string
  meal: MealType
  logs: MealLog[]
  lines: ConsumptionLine[]
  cooked: CookedLeftovers | null
  // «Se acabó» de lo «a ojo»: ids de alimentos `presence` que pasan a «no hay» con la confirmación.
  finished?: string[]
}

type LogRow = {
  user_id: string
  status: MealStatus
  away_size: AwaySize | null
  kcal: number | null
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
  from_pot: boolean
  auto_confirmed: boolean
  detail: unknown
  estimate_text: string | null
  estimate_source: EstimateSource | null
}
type ConfirmationRow = { plan_date: string; meal: MealType; missing: unknown; meal_logs: LogRow[] }

const num = (value: unknown): number => Number(value)

function parseMissing(raw: unknown): MissingLine[] {
  if (!Array.isArray(raw)) return []
  const lines = raw.flatMap((item): MissingLine[] => {
    if (typeof item !== 'object' || item === null) return []
    const { food_id: foodId, dish_id: dishId, quantity } = item as Record<string, unknown>
    const amount = num(quantity)
    if (!Number.isFinite(amount) || amount <= 0) return []
    const food = typeof foodId === 'string' ? foodId : null
    const dish = typeof dishId === 'string' ? dishId : null
    return food === null && dish === null ? [] : [{ foodId: food, dishId: dish, quantity: amount }]
  })
  return sumSameThing(lines)
}

// Cada persona deja sus faltas por separado: se avisa una vez por alimento o plato.
function sumSameThing(lines: MissingLine[]): MissingLine[] {
  const totals = new Map<string, MissingLine>()
  for (const line of lines) {
    const key = `${line.foodId}|${line.dishId}`
    const quantity = Math.round(((totals.get(key)?.quantity ?? 0) + line.quantity) * 100) / 100
    totals.set(key, { ...line, quantity })
  }
  return [...totals.values()]
}

function detailOf(raw: unknown): { detail?: MealDetail } {
  const detail = parseMealDetail(raw)
  return detail ? { detail } : {}
}

function toLog(row: LogRow): MealLog {
  return {
    userId: row.user_id,
    status: row.status,
    awaySize: row.away_size,
    macros:
      row.kcal === null
        ? null
        : { kcal: num(row.kcal), protein: num(row.protein_g), carbs: num(row.carbs_g), fat: num(row.fat_g) },
    ...(row.from_pot ? { fromPot: true } : {}),
    ...(row.auto_confirmed ? { autoConfirmed: true as const } : {}),
    ...detailOf(row.detail),
    ...(row.estimate_source ? { estimate: { text: row.estimate_text, source: row.estimate_source } } : {}),
  }
}

// Las comidas confirmadas entre dos fechas (ISO, ambas incluidas), con el estado de cada persona.
export async function fetchMealConfirmations(
  householdId: string,
  from: string,
  to: string,
): Promise<Result<MealConfirmation[]>> {
  const { data, error } = await supabase
    .from('meal_confirmations')
    .select('plan_date, meal, missing, meal_logs(user_id, status, away_size, kcal, protein_g, carbs_g, fat_g, from_pot, auto_confirmed, detail, estimate_text, estimate_source)')
    .eq('household_id', householdId)
    .gte('plan_date', from)
    .lte('plan_date', to)
  if (error) return failure(LOAD_FAILED)
  return {
    data: (data as unknown as ConfirmationRow[]).map((row) => ({
      date: row.plan_date,
      meal: row.meal,
      missing: parseMissing(row.missing),
      logs: row.meal_logs.map(toLog),
    })),
    error: null,
  }
}

const linePayload = (line: ConsumptionLine) => ({
  ...('foodId' in line ? { food_id: line.foodId } : { dish_id: line.dishId }),
  quantity: line.quantity,
  ...(line.userId ? { user_id: line.userId } : {}),
})

const logPayload = (log: MealLog) => ({
  user_id: log.userId,
  status: log.status,
  // El servidor lo da por cierto en quien come si no viene: se manda siempre que se sabe.
  ...(log.fromPot === undefined ? {} : { from_pot: log.fromPot }),
  ...(log.detail ? { detail: log.detail } : {}),
  ...(log.awaySize ? { away_size: log.awaySize } : {}),
  ...(log.estimate ? { estimate_source: log.estimate.source, ...(log.estimate.text ? { estimate_text: log.estimate.text } : {}) } : {}),
  ...(log.macros
    ? { kcal: log.macros.kcal, protein: log.macros.protein, carbs: log.macros.carbs, fat: log.macros.fat }
    : {}),
})

const confirmArgs = (householdId: string, input: ConfirmInput) => ({
  hid: householdId,
  on_date: input.date,
  which_meal: input.meal,
  people: input.logs.map(logPayload),
  lines: input.lines.map(linePayload),
  cooked: input.cooked
    ? { dish_id: input.cooked.dishId, servings: input.cooked.servings, location: input.cooked.location }
    : null,
  finished: input.finished ?? [],
})

// Devuelve lo que faltaba en casa (vacío si todo estaba).
export async function confirmMeal(householdId: string, input: ConfirmInput): Promise<Result<MissingLine[]>> {
  const { data, error } = await supabase.rpc('confirm_meal', confirmArgs(householdId, input))
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: parseMissing(data), error: null }
}

// Edita lo ya confirmado de esas personas: deshace su registro y confirma lo nuevo, todo o nada (si lo salido ya se
// ajustó a mano, `confirmation_changed` y no cambia nada).
export async function replaceMealConfirmation(householdId: string, input: ConfirmInput): Promise<Result<MissingLine[]>> {
  const { data, error } = await supabase.rpc('replace_meal_confirmation', confirmArgs(householdId, input))
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: parseMissing(data), error: null }
}

// Resuelve varias comidas de golpe (Fuera, Saltada o Sin registrar): sin stock, sin plazo hacia atrás y todo o nada.
// Las que ya estaban confirmadas se saltan y se cuentan en `already`.
export async function resolveMeals(
  householdId: string,
  meals: Array<{ date: string; meal: MealType; logs: MealLog[] }>,
): Promise<Result<{ resolved: number; already: number }>> {
  const { data, error } = await supabase.rpc('resolve_meals', {
    hid: householdId,
    meals: meals.map((item) => ({ date: item.date, meal: item.meal, people: item.logs.map(logPayload) })),
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  const counts = (data ?? {}) as { resolved?: unknown; already?: unknown }
  return { data: { resolved: num(counts.resolved ?? 0), already: num(counts.already ?? 0) }, error: null }
}

// Deshace lo de una persona: sus salidas vuelven al stock, y lo de la comida si era la última que comió de ella.
export async function undoMealConfirmation(
  householdId: string,
  date: string,
  meal: MealType,
  userId: string,
): Promise<Result<null>> {
  const { error } = await supabase.rpc('undo_meal_confirmation', {
    hid: householdId,
    on_date: date,
    which_meal: meal,
    person: userId,
  })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}
