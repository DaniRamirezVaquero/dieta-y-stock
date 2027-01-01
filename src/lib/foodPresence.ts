import { LOAD_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { failure, type Result } from '@/lib/result'
import { fetchStock } from '@/lib/stock'
import { supabase } from '@/lib/supabase'

// «Hay / no hay» de un alimento a ojo sin envases. listWeek = lunes de la semana de compra si se marcó «comprado»
// en la lista; null si se puso a mano.
// `wantQty`: cantidad a comprar de un producto de casa (fase 55b); se recuerda al comprarlo.
export type FoodPresence = { foodId: string; inStock: boolean; listWeek: string | null; wantQty?: number | null; changedAt?: string | null }

export async function fetchFoodPresence(householdId: string): Promise<Result<Map<string, FoodPresence>>> {
  const { data, error } = await supabase
    .from('food_presence')
    .select('food_id, in_stock, list_week, want_qty, changed_at')
    .eq('household_id', householdId)

  if (error) return failure(LOAD_FAILED)
  return {
    data: new Map(
      data.map((row) => [row.food_id, { foodId: row.food_id, inStock: row.in_stock, listWeek: row.list_week, wantQty: row.want_qty, changedAt: row.changed_at }]),
    ),
    error: null,
  }
}

export async function setFoodPresence(
  householdId: string,
  foodId: string,
  present: boolean,
  listWeek: string | null = null,
  // Fecha de renovación que se devuelve al deshacer; sin ella, ahora (#280).
  since: string | null = null,
): Promise<Result<null>> {
  const { error } = await supabase.rpc('set_food_presence', {
    hid: householdId,
    food: foodId,
    present,
    ...(listWeek === null ? {} : { week: listWeek }),
    ...(since === null ? {} : { since }),
  })
  if (error) return failure(catalogErrorMessage(error))
  return { data: null, error: null }
}

// Un alimento que pasa a «hay / no hay» con envases en casa queda apuntado como que hay; sin ellos, no se toca.
export async function markPresentIfStocked(householdId: string, foodId: string): Promise<Result<null>> {
  const stock = await fetchStock(householdId)
  if (stock.error) return stock
  const stocked = stock.data.some((item) => item.foodId === foodId && item.quantity > 0)
  return stocked ? setFoodPresence(householdId, foodId, true) : { data: null, error: null }
}

export const isPresent = (presence: ReadonlyMap<string, FoodPresence>, foodId: string): boolean =>
  presence.get(foodId)?.inStock === true
