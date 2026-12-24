import { LOAD_FAILED } from '@/lib/catalogErrors'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// Cuánto tiempo sigue contando como recién descongelado.
const THAWED_DAYS = 3
const DAY_MS = 86_400_000

// De estos envases, los que se han sacado del congelador hace poco.
export async function fetchThawedItemIds(householdId: string, itemIds: string[]): Promise<Result<string[]>> {
  try {
    const { data, error } = await supabase
      .from('stock_movements')
      .select('item_id')
      .eq('household_id', householdId)
      .eq('kind', 'move')
      .eq('from_location', 'freezer')
      .gte('created_at', new Date(Date.now() - THAWED_DAYS * DAY_MS).toISOString())
      .in('item_id', itemIds)
    return error ? failure(LOAD_FAILED) : { data: data.map((row) => row.item_id), error: null }
  } catch {
    return failure(LOAD_FAILED)
  }
}
