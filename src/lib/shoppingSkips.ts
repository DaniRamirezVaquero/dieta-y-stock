import { LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// «Esta vez no»: un alimento que esa semana de compra se resuelve con lo de casa. Va por semana de compra (el lunes
// de `list_week`), igual que `rowKey` en la lista.
export type ShoppingSkip = { foodId: string; listWeek: string }

export async function fetchShoppingSkips(householdId: string, mondays: string[]): Promise<Result<ShoppingSkip[]>> {
  const { data, error } = await supabase
    .from('shopping_skips')
    .select('food_id, list_week')
    .eq('household_id', householdId)
    .in('list_week', mondays)
  if (error) return failure(LOAD_FAILED)
  return { data: data.map((row) => ({ foodId: row.food_id, listWeek: row.list_week })), error: null }
}

export async function addShoppingSkip(householdId: string, foodId: string, listWeek: string): Promise<Result<null>> {
  const { error } = await supabase.from('shopping_skips').insert({ household_id: householdId, food_id: foodId, list_week: listWeek })
  // Saltarlo dos veces (otro miembro lo acaba de hacer) es lo mismo que haberlo saltado.
  if (error && error.code !== '23505') return failure(catalogErrorMessage(error, SAVE_FAILED))
  return { data: null, error: null }
}

export async function removeShoppingSkip(householdId: string, foodId: string, listWeek: string): Promise<Result<null>> {
  const { error } = await supabase
    .from('shopping_skips')
    .delete()
    .eq('household_id', householdId)
    .eq('food_id', foodId)
    .eq('list_week', listWeek)
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  return { data: null, error: null }
}
