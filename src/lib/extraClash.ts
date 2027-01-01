import type { DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { mealTimeOf, type MealTimes } from '@/lib/mealSchedule'
import { hasLog, needsConfirmation } from '@/lib/pendingMeals'

export const CLASH_MARGIN_MIN = 30

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

// La comida del plan a cuya hora cae una puntual (#324): a 30 min o menos, que pida confirmación y siga pendiente y en
// casa para alguna de las personas elegidas. Con varias, la más cercana.
export function clashingMeal(
  view: DayView,
  { date, time, userIds, times }: { date: string; time: string; userIds: string[]; times: MealTimes },
): { meal: MealType; time: string } | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null
  const waiting = (meal: MealType) =>
    view.people.some(
      (person) =>
        userIds.includes(person.member.userId) &&
        !person.awayMeals.includes(meal) &&
        !hasLog(view.confirmations, date, meal, person.member.userId),
    )
  const near = view.menu
    .filter((entry) => needsConfirmation(entry) && waiting(entry.meal))
    .map((entry) => {
      const at = mealTimeOf(times, entry.meal, date)
      return { meal: entry.meal, time: at, distance: Math.abs(minutes(at) - minutes(time)) }
    })
    .filter((item) => item.distance <= CLASH_MARGIN_MIN)
    .sort((a, b) => a.distance - b.distance)[0]
  return near ? { meal: near.meal, time: near.time } : null
}
