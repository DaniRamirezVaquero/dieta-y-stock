import { buildDayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { shakeAdditionOf } from '@/lib/mealAdditionsView'
import type { MealNeed } from '@/lib/mealNeeds'
import type { DayData } from '@/lib/today'

export type ShakeMeal = { date: string; meal: MealType; userId: string }

// En qué comida tiene cada persona el batido cada día: el añadido a mano o, sin él, el del plan (como unmarkedShake).
// El servidor no puede calcularlo, y de ello salen sus avisos. En una comida libre o de la que esa persona está fuera no
// se puede marcar, así que no se sube.
export function shakeMealsFor(data: DayData, dates: string[]): ShakeMeal[] {
  return dates.flatMap((date) => {
    const view = buildDayView(data, date)
    return view.people.flatMap((person): ShakeMeal[] => {
      const meal = shakeAdditionOf(person)?.meal ?? person.portions?.shake?.meal
      if (!meal || person.awayMeals.includes(meal) || view.menu.some((entry) => entry.meal === meal && entry.isFree)) return []
      return [{ date, meal, userId: person.member.userId }]
    })
  })
}

// Pone en cada comida quién tiene el batido. Si esa comida no se subía (no lleva nada más), se crea sin comensales para
// que los demás avisos la ignoren.
export function withShakes(needs: MealNeed[], shakes: ShakeMeal[]): MealNeed[] {
  const same = (a: { date: string; meal: MealType }, b: { date: string; meal: MealType }) =>
    a.date === b.date && a.meal === b.meal
  const usersOf = (meal: { date: string; meal: MealType }) =>
    shakes.filter((shake) => same(shake, meal)).map((shake) => shake.userId).sort()
  const known = needs.map((need) => ({ ...need, shakeUserIds: usersOf(need) }))
  const extra = shakes.filter(
    (shake, index) => !needs.some((need) => same(need, shake)) && shakes.findIndex((other) => same(other, shake)) === index,
  )
  return [
    ...known,
    ...extra.map(({ date, meal }) => ({
      date,
      meal,
      foodIds: [],
      dishIds: [],
      dinerIds: [],
      foodGrams: {},
      shakeUserIds: usersOf({ date, meal }),
    })),
  ]
}
