import * as z from 'zod'
import type { MealType } from '@/lib/dietLabels'
import type { Macros } from '@/lib/nutrition'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'

export const ESTIMATE_FAILED = 'Gemini no responde ahora. Copia el prompt y pégalo en su app, o elige a ojo.'

const answerSchema = z.object({
  macros: z.object({
    kcal: z.number().positive(),
    protein: z.number().min(0),
    carbs: z.number().min(0),
    fat: z.number().min(0),
  }),
})

// Pide a la Edge Function `meal-estimate` (Gemini) las kcal y macros de lo que escribió una persona. Cualquier fallo
// (sin cuota, sin respuesta, respuesta rara) es el mismo aviso: la persona siempre puede seguir con los tamaños.
export async function estimateMeal(householdId: string, meal: MealType, text: string): Promise<Result<{ macros: Macros }>> {
  try {
    const answer = await supabase.functions.invoke<unknown>('meal-estimate', { body: { householdId, meal, text } })
    if (answer.error) return failure(ESTIMATE_FAILED)
    const parsed = answerSchema.safeParse(answer.data)
    return parsed.success ? { data: parsed.data, error: null } : failure(ESTIMATE_FAILED)
  } catch {
    return failure(ESTIMATE_FAILED)
  }
}
