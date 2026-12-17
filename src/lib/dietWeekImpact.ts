import type { PlanDay } from '@/lib/planResolve'

// Ids de las dietas que sirven alguna comida de la semana con una elección guardada o dentro de una tanda.
// Cambiar la semana de la rotación cambia los bloques de la dieta: esas elecciones y tandas dejan de verse
// (no se borran, y volver al orden normal las recupera).
export function dietsWithPlanRecords(days: PlanDay[]): string[] {
  const ids = new Set<string>()
  for (const day of days) {
    for (const meal of day.meals) {
      if (!meal.isDefault || meal.batchId || Object.keys(meal.personOptions).length > 0) ids.add(meal.diet.id)
    }
  }
  return [...ids]
}
