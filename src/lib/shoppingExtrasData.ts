import { LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { failure, type Result } from '@/lib/result'
import type { ShoppingExtra } from '@/lib/shoppingExtras'
import { supabase } from '@/lib/supabase'

// Lo añadido a mano que cuenta en una lista: el de su semana y el de las anteriores que aún no se ha comprado.
export async function fetchShoppingExtras(householdId: string, lastMonday: string): Promise<Result<ShoppingExtra[]>> {
  const { data, error } = await supabase
    .from('shopping_extras')
    .select('id, food_id, list_week, grams')
    .eq('household_id', householdId)
    .lte('list_week', lastMonday)
  if (error) return failure(LOAD_FAILED)
  return {
    data: data.map((row) => ({
      id: row.id,
      foodId: row.food_id,
      listWeek: row.list_week,
      // numeric llega como número o como texto según el cliente.
      grams: row.grams === null ? null : Number(row.grams),
    })),
    error: null,
  }
}

// grams null = «a ojo».
export async function addShoppingExtra(householdId: string, foodId: string, listWeek: string, grams: number | null): Promise<Result<null>> {
  const { error } = await supabase
    .from('shopping_extras')
    .insert({ household_id: householdId, food_id: foodId, list_week: listWeek, grams })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  return { data: null, error: null }
}

// Quita todo lo añadido a mano de ese alimento hasta esa semana de compra (incluida).
export async function removeShoppingExtras(householdId: string, foodId: string, upToWeek: string): Promise<Result<null>> {
  const { error } = await supabase
    .from('shopping_extras')
    .delete()
    .eq('household_id', householdId)
    .eq('food_id', foodId)
    .lte('list_week', upToWeek)
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  return { data: null, error: null }
}
