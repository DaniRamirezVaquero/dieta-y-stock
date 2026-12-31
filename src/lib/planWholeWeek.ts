// «Para toda la semana»: la misma opción en esa comida los días de la semana visible que la ofrecen, de hoy en
// adelante: lo que ya pasó no se reescribe.
import type { MealType } from '@/lib/dietLabels'
import type { DietOption } from '@/lib/diets'
import type { ChoiceChange } from '@/lib/planBatches'
import { choiceIdFor, type PlanDay, type PlannedMeal } from '@/lib/planResolve'
import { normalizeSearch } from '@/lib/text'

type Offer = { meal: PlannedMeal; match: DietOption }

// En cada día, la misma opción (mismo id) o, si el bloque es otro (almuerzos por día), la marcada con su nombre.
function offers(days: PlanDay[], meal: MealType, option: DietOption, today: string): Offer[] {
  const name = normalizeSearch(option.name)
  return days.filter((day) => day.date >= today).flatMap((day) =>
    day.meals.flatMap((planned) => {
      if (planned.meal !== meal || !planned.option) return []
      const { options } = planned.slot
      const match =
        options.find((candidate) => candidate.id === option.id) ??
        options.find((candidate) => normalizeSearch(candidate.name) === name)
      return match ? [{ meal: planned, match }] : []
    }),
  )
}

// Los días que quedan cuya comida tiene otras opciones pero no esta: ahí no se puede poner. Las libres no cuentan.
export function wholeWeekMissing(days: PlanDay[], meal: MealType, option: DietOption, today: string): string[] {
  const offered = new Set(offers(days, meal, option, today).map((offer) => offer.meal.date))
  return days
    .filter((day) => day.date >= today && !offered.has(day.date))
    .filter((day) => day.meals.some((planned) => planned.meal === meal && planned.option))
    .map((day) => day.date)
}

// Solo los días que aún no la tienen. optionId null si es la del turno de ese día.
export function wholeWeekChanges(days: PlanDay[], meal: MealType, option: DietOption, today: string): ChoiceChange[] {
  return offers(days, meal, option, today)
    .filter(({ meal: planned, match }) => planned.option?.id !== match.id)
    .map(({ meal: planned, match }) => ({
      date: planned.date,
      meal,
      optionId: choiceIdFor(planned, match.id),
    }))
}

// En cuántos días, de los que quedan de la semana, quedaría esa opción.
export function wholeWeekReach(days: PlanDay[], meal: MealType, option: DietOption, today: string): number {
  return offers(days, meal, option, today).length
}
