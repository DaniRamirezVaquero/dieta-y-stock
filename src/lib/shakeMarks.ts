import type { MealType } from '@/lib/dietLabels'
import { supabase } from '@/lib/supabase'

export const shakeMarkKey = (userId: string, meal: MealType): string => `${userId}|${meal}`

// Batidos marcados con «Tomado» desde la notificación (issue 73). Es solo una señal en la tarjeta: si no se puede leer,
// no se enseña nada.
export async function fetchShakeMarks(householdId: string, date: string): Promise<Set<string>> {
  try {
    const { data, error } = await supabase
      .from('shake_marks')
      .select('user_id, meal')
      .eq('household_id', householdId)
      .eq('mark_date', date)
    return new Set(error ? [] : data.map((row) => shakeMarkKey(row.user_id, row.meal)))
  } catch {
    return new Set()
  }
}
