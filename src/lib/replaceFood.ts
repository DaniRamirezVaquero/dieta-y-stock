import { catalogErrorMessage, SAVE_FAILED } from '@/lib/catalogErrors'
import { failure, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

// Cambia un alimento por otro en toda la dieta: elementos de las dietas, ingredientes de los platos y el café y la leche
// del desayuno. La cantidad se conserva (en la misma unidad si el nuevo la tiene; si no, en gramos). No toca el stock.
// Devuelve cuántas filas ha cambiado.
export async function replaceDietFood(householdId: string, fromFoodId: string, toFoodId: string): Promise<Result<number>> {
  const { data, error } = await supabase.rpc('replace_diet_food', { hid: householdId, from_food: fromFoodId, to_food: toFoodId })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  // Los avisos de descongelar y cocinar salen de la dieta.
  markPlanChanged()
  return { data, error: null }
}
