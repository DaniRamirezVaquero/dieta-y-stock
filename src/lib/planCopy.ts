import { addDays } from '@/lib/dates'
import { blockOptions } from '@/lib/dayMenu'
import type { ChoiceChange } from '@/lib/planBatches'
import { choiceIdFor, type PlanDay, type PlannedMeal } from '@/lib/planResolve'

export const COPY_WEEKS_BACK = 4
const DAYS_PER_WEEK = 7

// Lunes de las semanas que se ofrecen como origen, de la más reciente a la más antigua.
export const copySourceWeeks = (monday: string): string[] =>
  Array.from({ length: COPY_WEEKS_BACK }, (_, index) => addDays(monday, -DAYS_PER_WEEK * (index + 1)))

// Lunes→lunes…: copia las elecciones hechas a mano del mismo bloque (slot.id igual); donde el origen iba por turno, el
// destino sigue su propio turno. No copia «fuera» ni reescribe los días anteriores a `today`.
export function copyWeekChoices(source: PlanDay[], target: PlanDay[], today: string): ChoiceChange[] {
  const changes: ChoiceChange[] = []
  target.forEach((day, index) => {
    for (const dst of day.meals) {
      if (dst.date < today || !dst.option || blockOptions(dst.slot.options).length < 2) continue
      const src = source[index]?.meals.find((meal) => meal.meal === dst.meal)
      // Lo traído de otro día no se copia (#453).
      if (!src?.option || src.option.broughtFrom || src.slot.id !== dst.slot.id) continue
      if (src.isDefault) {
        if (!dst.isDefault) changes.push({ date: dst.date, meal: dst.meal, optionId: null })
        continue
      }
      if (src.option.id === dst.option.id) continue
      changes.push({ date: dst.date, meal: dst.meal, optionId: choiceIdFor(dst, src.option.id) })
    }
  })
  return changes
}

// Quita de la copia las comidas ya hechas (la de hoy ya confirmada). `kept` dice si se ha quitado alguna.
export function withoutDoneMeals(
  changes: ChoiceChange[],
  target: PlanDay[],
  isDone: (planned: PlannedMeal) => boolean,
): { changes: ChoiceChange[]; kept: boolean } {
  const meals = target.flatMap((day) => day.meals)
  const open = changes.filter((change) => {
    const planned = meals.find((meal) => meal.date === change.date && meal.meal === change.meal)
    return !planned || !isDone(planned)
  })
  return { changes: open, kept: open.length < changes.length }
}
