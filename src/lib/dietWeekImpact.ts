import { mondayOf, todayISO } from '@/lib/dates'
import type { DietSummary } from '@/lib/diets'
import type { PlanDay } from '@/lib/planResolve'

// Ids de las dietas que sirven alguna comida de la semana con una elección guardada o dentro de una tanda.
// Cambiar la semana de la rotación cambia los bloques de la dieta: esas elecciones y tandas dejan de verse
// (no se borran, y volver al orden normal las recupera).
export function dietsWithPlanRecords(days: PlanDay[]): string[] {
  const ids = new Set<string>()
  for (const day of days) {
    for (const meal of day.meals) {
      if ((!meal.isDefault && !meal.option?.broughtFrom) || meal.batchId || Object.keys(meal.personOptions).length > 0) ids.add(meal.diet.id)
    }
  }
  return [...ids]
}

// Solo dietas con rotación que ya existen esa semana (la RPC rechaza lunes anteriores a la semana de inicio),
// y nunca en semanas pasadas: no se reescriben. Sin ninguna, no hay nada que enseñar.
export function eligibleDiets(diets: DietSummary[], monday: string): DietSummary[] {
  return monday < mondayOf(todayISO())
    ? []
    : diets.filter((diet) => diet.rotationWeeks > 1 && mondayOf(diet.startsOn) <= monday)
}
