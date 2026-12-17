import { LOAD_FAILED } from '@/lib/catalogErrors'
import { addDays } from '@/lib/dates'
import type { DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { loadRange } from '@/lib/mealRangeLoad'
import type { MealConfirmation } from '@/lib/mealLogs'
import { hasLog, needsConfirmation } from '@/lib/pendingMeals'
import { PROTEIN_WEEK_DAYS } from '@/lib/proteinWeek'
import { failure, success, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

// Fechas (de `from` a `to`, ambas incluidas) en que `userId` sacó del stock el alimento del batido: el batido que se
// tomó de verdad aunque la confirmación no guardara su línea.
export async function fetchShakeDays(
  householdId: string,
  userId: string,
  foodId: string,
  from: string,
  to: string,
): Promise<Result<string[]>> {
  const { data, error } = await supabase
    .from('stock_movements')
    .select('plan_date, stock_items!inner(food_id)')
    .eq('household_id', householdId)
    .eq('kind', 'consume')
    .eq('for_user', userId)
    .eq('stock_items.food_id', foodId)
    .gte('plan_date', from)
    .lte('plan_date', to)
  if (error) return failure(LOAD_FAILED)
  return success([...new Set(data.flatMap((row) => (row.plan_date === null ? [] : [row.plan_date])))])
}

// Un día es completo si la persona estaba en la casa, el plan tiene comidas que se confirman y todas tienen su
// registro (en cualquier estado) con macros: «Sin registrar» y los registros sin objetivo no saben cuánto comió, así
// que no completan el día. Las libres no piden registro: valen «normal».
export function completeDaysOf(
  views: Array<{ date: string; view: DayView }>,
  confirmations: MealConfirmation[],
  userId: string,
): string[] {
  return views
    .filter(({ view }) => view.people.some((person) => person.member.userId === userId))
    .filter(({ date, view }) => {
      const meals = view.menu.filter(needsConfirmation)
      return meals.length > 0 && meals.every((entry) => hasLog(confirmations, date, entry.meal, userId) && hasMacros(confirmations, date, entry.meal, userId))
    })
    .map(({ date }) => date)
}

const hasMacros = (confirmations: MealConfirmation[], date: string, meal: MealType, userId: string): boolean =>
  confirmations.some(
    (item) => item.date === date && item.meal === meal && item.logs.some((log) => log.userId === userId && log.macros !== null),
  )

export type ProteinWeekData = { confirmations: MealConfirmation[]; completeDays: string[] }

// Los 7 días anteriores a `today`: sus registros y cuáles tienen todas las comidas del plan de la persona.
export async function loadProteinWeekData(householdId: string, userId: string, today: string): Promise<Result<ProteinWeekData>> {
  const dates = Array.from({ length: PROTEIN_WEEK_DAYS }, (_, index) => addDays(today, index - PROTEIN_WEEK_DAYS))
  const range = await loadRange(householdId, dates)
  if (range.error) return range
  const { views, confirmations } = range.data
  return success({ confirmations, completeDays: completeDaysOf(views, confirmations, userId) })
}
