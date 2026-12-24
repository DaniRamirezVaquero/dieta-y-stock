import { z } from 'zod'
import type { Compensation } from '@/lib/compensation'
import type { Lightening } from '@/lib/compensationApply'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'

// Lo que se guarda de la compensación de una persona en un día (issue 108) y cómo se lee de vuelta. El jsonb lo escribe
// su dueña o dueño: lo que no encaje se ignora, sin tumbar la pantalla.

export type CompensationChoice = 'accepted' | 'rejected'

export type CompensationRecord = {
  userId: string
  date: string
  // Cuándo se enseñó el aviso por primera vez.
  shownAt: string | null
  // La última respuesta. «rejected» calla el aviso el resto del día; lo aceptado antes sigue aplicado.
  choice: CompensationChoice | null
  compensation: Compensation | null
}

const meal = z.enum(MEAL_ORDER as [MealType, ...MealType[]])
const macros = z.object({ kcal: z.number(), protein: z.number(), carbs: z.number(), fat: z.number() })
const lightLine = z.object({
  ingredientId: z.string(),
  foodId: z.string(),
  grams: z.number().nonnegative(),
  units: z.number().nullable().default(null),
})
const lightDinner = z
  .object({
    name: z.string(),
    items: z.array(z.object({ foodId: z.string(), grams: z.number().nonnegative(), units: z.number().nullable().default(null) })),
  })
  .nullish()
const lightMeals = z.array(z.object({ meal, optionId: z.string(), dropped: z.boolean(), lines: z.array(lightLine), light: lightDinner }))
const stored = z.object({
  targetKcal: z.number(),
  thresholdPct: z.number(),
  forecastKcal: z.number(),
  afterKcal: z.number(),
  meals: z.array(
    z.object({
      meal,
      optionId: z.string(),
      dropped: z.boolean(),
      lines: z.array(lightLine.extend({ fromGrams: z.number() })),
      light: lightDinner,
      before: macros,
      after: macros,
    }),
  ),
})

export function parseCompensation(json: unknown, userId: string, date: string): Compensation | null {
  const parsed = stored.safeParse(json)
  return parsed.success ? { ...parsed.data, userId, date } : null
}

// Las filas de `lightened_meals` (de la otra persona: comida y gramos), juntadas por persona y día.
export function lighteningsOf(
  rows: { user_id: string; plan_date: string; meal: string; option_id: string; dropped: boolean; lines: unknown; light?: unknown }[],
): Lightening[] {
  const found = new Map<string, Lightening>()
  for (const row of rows) {
    const parsed = lightMeals.safeParse([{ meal: row.meal, optionId: row.option_id, dropped: row.dropped, lines: row.lines, light: row.light }])
    if (!parsed.success) continue
    const key = `${row.user_id}:${row.plan_date}`
    const item = found.get(key) ?? { userId: row.user_id, date: row.plan_date, meals: [] }
    found.set(key, { ...item, meals: [...item.meals, ...parsed.data] })
  }
  return [...found.values()]
}
