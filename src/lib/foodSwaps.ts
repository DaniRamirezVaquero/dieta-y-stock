// Mejora 87: lectura y escritura de grupos y sustituciones (la lógica pura está en foodEquivalence.ts).
import type { FoodSwap } from '@/lib/foodEquivalence'
import { failure, success, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

export const SWAP_SAVE_FAILED = 'No se ha podido guardar. Inténtalo de nuevo.'
const LOAD_FAILED = 'No se han podido cargar los equivalentes.'

export async function fetchFoodSwaps(householdId: string): Promise<Result<FoodSwap[]>> {
  const { data, error } = await supabase
    .from('food_swaps')
    .select('food_id, use_food_id, accepted, rejected_grams')
    .eq('household_id', householdId)
  if (error) return failure(LOAD_FAILED)
  return success(data.map((row) => ({ foodId: row.food_id, useFoodId: row.use_food_id, accepted: row.accepted, rejectedGrams: row.rejected_grams })))
}

async function write(run: () => PromiseLike<{ error: unknown }>): Promise<Result<null>> {
  const { error } = await run()
  if (error) return failure(SWAP_SAVE_FAILED)
  markPlanChanged()
  return success(null)
}

export const saveFoodSwap = (householdId: string, foodId: string, useFoodId: string, accept: boolean, grams: number) =>
  write(() => supabase.rpc('set_food_swap', { hid: householdId, food: foodId, use_food: useFoodId, accept, grams }))

export const joinFoodGroup = (householdId: string, foodId: string, otherId: string) =>
  write(() => supabase.rpc('join_food_group', { hid: householdId, food: foodId, other: otherId }))

export const leaveFoodGroup = (householdId: string, foodId: string) =>
  write(() => supabase.rpc('leave_food_group', { hid: householdId, food: foodId }))

// Qué hacer con el grupo al guardar la ficha: juntarlo con otro alimento (id), sacarlo o nada.
export type GroupChange = { join: string } | { leave: true } | null

export function saveGroupChange(householdId: string, foodId: string, change: GroupChange) {
  if (!change) return null
  return 'leave' in change ? leaveFoodGroup(householdId, foodId) : joinFoodGroup(householdId, foodId, change.join)
}
