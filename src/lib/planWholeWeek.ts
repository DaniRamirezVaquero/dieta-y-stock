// «Para toda la semana»: la misma opción en esa comida los días de la semana visible que la ofrecen, de hoy en
// adelante: lo que ya pasó o ya está confirmado no se reescribe.
import { blockOptions } from '@/lib/dayMenu'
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
      const options = blockOptions(planned.slot.options)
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

// Quita de la semana las comidas ya hechas a las que esto cambiaría la opción (la de hoy ya confirmada), para que
// ni se guarden ni se cuenten. Las que ya tienen esa opción se quedan. `kept` dice si se ha quitado alguna.
export function wholeWeekOpenDays(
  days: PlanDay[],
  meal: MealType,
  option: DietOption,
  today: string,
  isDone: (planned: PlannedMeal) => boolean,
): { days: PlanDay[]; kept: boolean } {
  const changing = new Set(wholeWeekChanges(days, meal, option, today).map((change) => change.date))
  let kept = false
  const open = days.map((day) => {
    const meals = day.meals.filter((planned) => !(planned.meal === meal && changing.has(planned.date) && isDone(planned)))
    if (meals.length === day.meals.length) return day
    kept = true
    return { ...day, meals }
  })
  return { days: open, kept }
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
