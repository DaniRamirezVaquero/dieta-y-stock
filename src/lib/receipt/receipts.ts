import { LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/types/database'
import type { ImportPayload, ReceiptAlias } from './receiptMatch'

// El diccionario aprendido de la casa: descripción normalizada → alimento y gramos por unidad, o «ignorar».
export async function fetchReceiptAliases(householdId: string): Promise<Result<ReceiptAlias[]>> {
  const { data, error } = await supabase
    .from('receipt_aliases')
    .select('alias, food_id, unit_grams, ignored')
    .eq('household_id', householdId)
  if (error) return failure(LOAD_FAILED)
  return {
    data: data.map((row) => ({
      alias: row.alias,
      foodId: row.food_id,
      unitGrams: row.unit_grams === null ? null : Number(row.unit_grams),
      ignored: row.ignored,
    })),
    error: null,
  }
}

// Una sola RPC atómica: registra el ticket, aprende las equivalencias y mete lo comprado en el stock. Devuelve el id del ticket.
export async function importReceipt(householdId: string, payload: ImportPayload): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('import_receipt', { hid: householdId, receipt: payload as unknown as Json })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data, error: null }
}
