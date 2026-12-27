// Issue 244: lectura y escritura de lo que cada persona no come (la lógica pura está en foodExclusions.ts).
import { LOAD_FAILED } from '@/lib/catalogErrors'
import type { FoodExclusion } from '@/lib/foodExclusions'
import { failure, success, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

export const EXCLUSION_SAVE_FAILED = 'No se ha podido guardar. Inténtalo de nuevo.'

export async function fetchFoodExclusions(householdId: string): Promise<Result<FoodExclusion[]>> {
  try {
    const { data, error } = await supabase
      .from('food_exclusions')
      .select('user_id, food_id, substitute_food_id')
      .eq('household_id', householdId)
      .order('created_at')
      .order('food_id')
    if (error) return failure(LOAD_FAILED)
    return success(data.map((row) => ({ userId: row.user_id, foodId: row.food_id, substituteFoodId: row.substitute_food_id })))
  } catch {
    return failure(LOAD_FAILED)
  }
}

async function write(run: () => PromiseLike<{ error: unknown }>): Promise<Result<null>> {
  const { error } = await run()
  if (error) return failure(EXCLUSION_SAVE_FAILED)
  markPlanChanged()
  return success(null)
}

// Crea o cambia el «no lo como» de un alimento; `substituteFoodId` null = sin sustituto.
export const saveFoodExclusion = (householdId: string, exclusion: FoodExclusion) =>
  write(() =>
    supabase.from('food_exclusions').upsert(
      {
        household_id: householdId,
        user_id: exclusion.userId,
        food_id: exclusion.foodId,
        substitute_food_id: exclusion.substituteFoodId,
      },
      { onConflict: 'household_id,user_id,food_id' },
    ),
  )

export const deleteFoodExclusion = (householdId: string, userId: string, foodId: string) =>
  write(() => supabase.from('food_exclusions').delete().eq('household_id', householdId).eq('user_id', userId).eq('food_id', foodId))
