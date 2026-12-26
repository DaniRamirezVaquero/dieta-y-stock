import { dietForMeal, slotFor } from '@/lib/dayMenu'
import { addDays, daysBetween } from '@/lib/dates'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { Diet } from '@/lib/diets'
import type { PlanAway } from '@/lib/planResolve'

// Ausencias marcadas a mano (plan_away) vistas como tramos de días. Las reglas semanales no entran: se quedan en la
// etiqueta de su comida y se cambian día a día.
export type AwayRun = { userId: string; from: string; to: string }

// Con menos comidas, un día suelto no es «estar fuera», sino una comida suelta.
const RUN_MIN_MEALS = 2

export function plannedMealsOn(diets: Diet[], date: string): MealType[] {
  const planned = MEAL_ORDER.filter((meal) => {
    const diet = dietForMeal(diets, date, meal)
    return diet !== null && diet !== undefined && slotFor(diet, date, meal) !== null
  })
  return planned.length > 0 ? planned : [...MEAL_ORDER]
}

// Un tramo: días seguidos con la persona fuera. Vale si tiene varios días o si su único día está entero.
export function awayRuns(manual: PlanAway[], mealsOn: (date: string) => MealType[]): AwayRun[] {
  const byUser = new Map<string, Map<string, Set<MealType>>>()
  for (const { userId, date, meal } of manual) {
    const days = byUser.get(userId) ?? new Map<string, Set<MealType>>()
    days.set(date, (days.get(date) ?? new Set<MealType>()).add(meal))
    byUser.set(userId, days)
  }

  const runs: AwayRun[] = []
  for (const [userId, days] of byUser) {
    const whole = (date: string) => mealsOn(date).every((meal) => days.get(date)?.has(meal))
    const counted = [...days.keys()].filter((date) => (days.get(date)?.size ?? 0) >= RUN_MIN_MEALS || whole(date)).sort()
    const spans: AwayRun[] = []
    for (const date of counted) {
      const last = spans.at(-1)
      if (last && addDays(last.to, 1) === date) spans[spans.length - 1] = { ...last, to: date }
      else spans.push({ userId, from: date, to: date })
    }
    runs.push(...spans.filter((run) => run.from !== run.to || whole(run.from)))
  }
  return runs.sort((a, b) => a.from.localeCompare(b.from) || a.userId.localeCompare(b.userId))
}

export const runDates = (run: AwayRun): string[] =>
  Array.from({ length: daysBetween(run.from, run.to) + 1 }, (_, index) => addDays(run.from, index))

// Los días del tramo que aún se pueden tocar (los pasados no).
export const remainingDates = (run: AwayRun, today: string): string[] => runDates(run).filter((date) => date >= today)

export const runOn = (runs: AwayRun[], userId: string, date: string): AwayRun | undefined =>
  runs.find((run) => run.userId === userId && run.from <= date && date <= run.to)

export const entriesOn = (manual: PlanAway[], userId: string, dates: string[]): PlanAway[] =>
  manual.filter((entry) => entry.userId === userId && dates.includes(entry.date))

export const sameAway = (a: PlanAway, b: PlanAway): boolean =>
  a.userId === b.userId && a.date === b.date && a.meal === b.meal
