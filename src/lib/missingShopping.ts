import { addDays, mondayOf } from '@/lib/dates'
import type { MealType } from '@/lib/dietLabels'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import { shoppingPath } from '@/routes/paths'

// Lo que falta comprar para hoy y para mañana (todas las comidas sin apuntar): el mismo cálculo que la notificación de
// «falta» (private.missing_items en el servidor, ver missing_shopping), que hoy solo mira almuerzo y cena. Hoy lo enseña en su lista de avisos y
// «Pendientes» enseña el detalle.
export type MissingItem = {
  name: string
  // Primera comida donde sale el alimento.
  meal: MealType
  mode: 'weighed' | 'by_pack' | 'presence'
  haveGrams: number
  needGrams: number | null
}

export type MissingShopping = { today: MissingItem[]; tomorrow: MissingItem[] }

export const NO_MISSING: MissingShopping = { today: [], tomorrow: [] }

const MISSING_FAILED = 'No se ha podido cargar lo que falta comprar.'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function parseItem(value: unknown): MissingItem | null {
  if (!isRecord(value) || typeof value.name !== 'string' || typeof value.meal !== 'string') return null
  const mode = value.mode === 'by_pack' || value.mode === 'presence' ? value.mode : 'weighed'
  return {
    name: value.name,
    meal: value.meal as MealType,
    mode,
    haveGrams: typeof value.have_grams === 'number' ? value.have_grams : 0,
    needGrams: typeof value.need_grams === 'number' ? value.need_grams : null,
  }
}

const parseItems = (value: unknown): MissingItem[] =>
  Array.isArray(value) ? value.flatMap((item) => parseItem(item) ?? []) : []

export function parseMissingShopping(data: unknown): MissingShopping {
  if (!isRecord(data)) return NO_MISSING
  return { today: parseItems(data.today), tomorrow: parseItems(data.tomorrow) }
}

// `userId` es de quién se mira («Mi día»); null = la casa entera («Casa»).
export async function fetchMissingShopping(
  householdId: string,
  today: string,
  userId: string | null,
): Promise<Result<MissingShopping>> {
  const { data, error } = await supabase.rpc('missing_shopping', { hid: householdId, on_date: today, person: userId })
  if (error) return failure(MISSING_FAILED)
  return { data: parseMissingShopping(data), error: null }
}

// A qué lista lleva el aviso: la semana del día en que falta (mañana puede caer en la siguiente, un domingo) y
// alcance «dieta», para que lo pedido se vea sea cual sea el alcance recordado en «Compra». Si falta hoy y mañana
// a la vez, manda hoy. La notificación push construye la misma url desde su `meal_date` (notifications.ts).
export function missingListPath(missing: MissingShopping, today: string): string {
  const day = missing.today.length > 0 ? today : addDays(today, 1)
  return shoppingPath(mondayOf(day), 'diet')
}

// «falta 1 cosa para mañana» / «faltan 3 cosas para hoy»: el título del aviso de «Hoy».
export function missingFragment(count: number, when: 'hoy' | 'mañana'): string | null {
  if (count === 0) return null
  return count === 1 ? `falta 1 cosa para ${when}` : `faltan ${count} cosas para ${when}`
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

// El detalle de «Pendientes», con las mismas palabras que la notificación: «no hay leche», «falta pechuga (hay 300 g
// de 500 g)».
export function missingDetail(item: MissingItem): string {
  const name = lowerFirst(item.name)
  const have = Math.round(item.haveGrams)
  if (item.mode !== 'weighed' || have === 0) return `no hay ${name}`
  if (item.needGrams === null) return `falta ${name}`
  return `falta ${name} (hay ${have} g de ${Math.round(item.needGrams)} g)`
}
