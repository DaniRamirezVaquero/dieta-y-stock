import { LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import type { MealType } from '@/lib/dietLabels'
import { failure, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'
import type { Database } from '@/types/database'

export type MealAdditionKind = Database['public']['Enums']['meal_addition_kind']
// Lo que se añade a una comida aún sin confirmar (fase 36 C): es plan de esa persona y no entra en el motor.
export type MealAddition = {
  id: string
  date: string
  meal: MealType
  userId: string
  foodId: string
  grams: number
  kind: MealAdditionKind
  // Mejora 80: nació de la propuesta automática (se puede ofrecer recalcular su dosis), no de un añadido manual.
  proposed?: boolean
}
export type NewMealAddition = Omit<MealAddition, 'id'>

// Para volver a escribir lo que se quitó (deshacer).
export const withoutId = ({ date, meal, userId, foodId, grams, kind, proposed }: MealAddition): NewMealAddition => ({
  date,
  meal,
  userId,
  foodId,
  grams,
  kind,
  proposed,
})

const COLUMNS = 'id, plan_date, meal, user_id, food_id, grams, kind, proposed'
const ONE_SHAKE = 'meal_additions_one_shake'
const ONE_FOOD = 'meal_additions_one_food'
export const SHAKE_TAKEN = 'Ya hay un batido ese día.'

type Row = Pick<Database['public']['Tables']['meal_additions']['Row'], 'id' | 'plan_date' | 'meal' | 'user_id' | 'food_id' | 'grams' | 'kind' | 'proposed'>

const toAddition = (row: Row): MealAddition => ({
  id: row.id,
  date: row.plan_date,
  meal: row.meal,
  userId: row.user_id,
  foodId: row.food_id,
  grams: Number(row.grams),
  kind: row.kind,
  proposed: row.proposed,
})

export async function fetchMealAdditions(householdId: string, from: string, to: string): Promise<Result<MealAddition[]>> {
  const { data, error } = await supabase
    .from('meal_additions')
    .select(COLUMNS)
    .eq('household_id', householdId)
    .gte('plan_date', from)
    .lte('plan_date', to)
  if (error) return failure(LOAD_FAILED)
  return { data: (data as Row[]).map(toAddition), error: null }
}

const clashes = (error: { message?: string } | null, index: string) => error?.message?.includes(index) ?? false

// Un alimento solo una vez por comida y persona: volver a añadirlo suma los gramos. Un segundo batido de la persona
// ese día no cabe (la dosis de uno ya puesto se cambia con `setAdditionGrams`).
export async function addMealAddition(householdId: string, input: NewMealAddition): Promise<Result<MealAddition>> {
  const { data, error } = await supabase
    .from('meal_additions')
    .insert({
      household_id: householdId,
      plan_date: input.date,
      meal: input.meal,
      user_id: input.userId,
      food_id: input.foodId,
      grams: input.grams,
      kind: input.kind,
      proposed: input.proposed ?? false,
    })
    .select(COLUMNS)
    .single()
  // Un batido repetido (otro miembro lo añadió a la vez) no suma dosis: es el segundo del día.
  if (clashes(error, ONE_FOOD)) return input.kind === 'shake' ? failure(SHAKE_TAKEN) : addToExisting(householdId, input)
  if (clashes(error, ONE_SHAKE)) return failure(SHAKE_TAKEN)
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: toAddition(data as Row), error: null }
}

async function addToExisting(householdId: string, input: NewMealAddition): Promise<Result<MealAddition>> {
  const found = await supabase
    .from('meal_additions')
    .select(COLUMNS)
    .eq('household_id', householdId)
    .eq('plan_date', input.date)
    .eq('meal', input.meal)
    .eq('user_id', input.userId)
    .eq('food_id', input.foodId)
    .single()
  if (found.error) return failure(SAVE_FAILED)
  const current = toAddition(found.data as Row)
  return setAdditionGrams(householdId, current.id, current.grams + input.grams)
}

export async function setAdditionGrams(householdId: string, id: string, grams: number): Promise<Result<MealAddition>> {
  const { data, error } = await supabase
    .from('meal_additions')
    .update({ grams })
    .eq('household_id', householdId)
    .eq('id', id)
    .select(COLUMNS)
    .single()
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: toAddition(data as Row), error: null }
}

// Cambia de comida lo añadido, solo ese día (fase 46: el batido que pasa a la merienda).
export async function moveMealAddition(householdId: string, id: string, meal: MealType): Promise<Result<MealAddition>> {
  const { data, error } = await supabase
    .from('meal_additions')
    .update({ meal })
    .eq('household_id', householdId)
    .eq('id', id)
    .select(COLUMNS)
    .single()
  if (clashes(error, ONE_FOOD)) return failure(SHAKE_TAKEN)
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: toAddition(data as Row), error: null }
}

export async function removeMealAddition(householdId: string, id: string): Promise<Result<null>> {
  const { error } = await supabase.from('meal_additions').delete().eq('household_id', householdId).eq('id', id)
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}
