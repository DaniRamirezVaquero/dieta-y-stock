import { SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { addDays } from '@/lib/dates'
import { dietForMeal } from '@/lib/dayMenu'
import type { MealType } from '@/lib/dietLabels'
import type { DietSummary } from '@/lib/diets'
import { failure, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

export type DietValidity = { name: string; startsOn: string; firstMeal: MealType }

const DUPLICATE_START = 'Ya hay otra dieta que empieza ese día. Elige otra fecha.'

// Error en línea de la fecha: vacía, o igual a la de otra dieta de la casa (la base lo impide con un índice único).
export function startDateError(startsOn: string, dietId: string, diets: DietSummary[]): string | null {
  if (!startsOn) return 'Elige la fecha de inicio.'
  if (diets.some((other) => other.id !== dietId && other.startsOn === startsOn)) return DUPLICATE_START
  return null
}

// La dieta anterior cubre hasta el día antes del nuevo inicio; los días que quedan sin dieta solo existen si
// esta es la primera de todas y se retrasa su inicio. Devuelve el rango «desde–hasta» (ambos incluidos) o null.
export function daysWithoutDiet(diet: DietSummary, newStart: string, diets: DietSummary[]): { from: string; to: string } | null {
  const hasPrevious = diets.some((other) => other.id !== diet.id && other.startsOn < diet.startsOn)
  if (hasPrevious || newStart <= diet.startsOn) return null
  return { from: diet.startsOn, to: addDays(newStart, -1) }
}

// Rango de días [from, to] cuyas comidas cambian de dieta al mover el inicio (null si no se mueve).
export function movedRange(oldStart: string, newStart: string): { from: string; to: string } | null {
  if (oldStart === newStart) return null
  return oldStart < newStart ? { from: oldStart, to: newStart } : { from: newStart, to: oldStart }
}

// Cuántas elecciones guardadas (comidas ya decididas) hay en los días que cambian de dieta.
export async function countChoicesInRange(householdId: string, range: { from: string; to: string }): Promise<Result<number>> {
  const count = async (table: 'plan_choices' | 'plan_person_choices') => {
    const { count: total, error } = await supabase
      .from(table)
      .select('plan_date', { count: 'exact', head: true })
      .eq('household_id', householdId)
      .gte('plan_date', range.from)
      .lte('plan_date', range.to)
    return { total: total ?? 0, error }
  }
  const [shared, personal] = await Promise.all([count('plan_choices'), count('plan_person_choices')])
  const error = shared.error ?? personal.error
  if (error) return failure(error.message)
  return { data: shared.total + personal.total, error: null }
}

export type ChosenMeal = { date: string; meal: MealType }

// Comidas ya elegidas en Plan (de la casa y de cada persona) desde un día. Puede repetir comidas.
export async function fetchChosenMeals(householdId: string, from: string): Promise<Result<ChosenMeal[]>> {
  const read = (table: 'plan_choices' | 'plan_person_choices') =>
    supabase.from(table).select('plan_date, meal').eq('household_id', householdId).gte('plan_date', from)
  const [shared, personal] = await Promise.all([read('plan_choices'), read('plan_person_choices')])
  const error = shared.error ?? personal.error
  if (error) return failure(error.message)
  const rows = [...(shared.data ?? []), ...(personal.data ?? [])]
  return { data: rows.map((row) => ({ date: row.plan_date, meal: row.meal as MealType })), error: null }
}

const NEW_DIET_ID = 'new'

// Cuántas comidas distintas, de hoy en adelante, pasarían a una dieta que empiece así (#317).
export function countMealsMovingToNewDiet(
  chosen: ChosenMeal[],
  start: { startsOn: string; firstMeal: MealType },
  today: string,
  diets: DietSummary[],
): number {
  const added: DietSummary = { ...start, id: NEW_DIET_ID, name: '', rotationWeeks: 1, weekShifts: [] }
  const all = [...diets, added]
  const moving = chosen.filter((item) => item.date >= today && dietForMeal(all, item.date, item.meal)?.id === NEW_DIET_ID)
  return new Set(moving.map((item) => `${item.date}|${item.meal}`)).size
}

export async function updateDietValidity(dietId: string, input: DietValidity): Promise<Result<null>> {
  const { data, error } = await supabase
    .from('diets')
    .update({ name: input.name.trim(), starts_on: input.startsOn, first_meal: input.firstMeal })
    .eq('id', dietId)
    .select('id')
  if (error) {
    if (error.code === '23505' || error.message?.includes('diets_household_start_key')) return failure(DUPLICATE_START)
    return failure(catalogErrorMessage(error, SAVE_FAILED))
  }
  if (data.length === 0) return failure('Ya no existe. Vuelve a la lista y recarga.')
  markPlanChanged()
  return { data: null, error: null }
}
