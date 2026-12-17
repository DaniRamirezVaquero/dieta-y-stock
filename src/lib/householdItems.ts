import { catalogErrorMessage, SAVE_FAILED } from '@/lib/catalogErrors'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// Apunta un producto de Mercadona en la lista de la casa (papel higiénico, detergente…). Crea el producto de casa si
// no existía y lo deja en «no hay»: eso es lo que lo pone en la lista. Devuelve el id del alimento.
export async function addHouseholdItem(householdId: string, productId: string): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('add_household_item', { hid: householdId, product: productId })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  return { data, error: null }
}
