import { homePortions, type DayPerson, type DayView } from '@/lib/dayView'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { MenuEntry } from '@/lib/dayMenu'
import type { DietOption } from '@/lib/diets'
import { personalEntry, type PersonExclusions } from '@/lib/foodExclusions'
import type { MealConfirmation } from '@/lib/mealLogs'
import { hasLog } from '@/lib/pendingMeals'

// Lo que otra comida tiene que moverse para que se diga (issue 303).
const MIN_MOVE_KCAL = 10

function withOption(menu: MenuEntry[], meal: MealType, option: DietOption, exclusions: PersonExclusions | undefined, view: DayView): MenuEntry[] {
  return menu.map((entry) =>
    entry.meal === meal ? personalEntry({ ...entry, option, dishes: undefined }, exclusions, view.catalog) : entry,
  )
}

const kcalOf = (person: DayPerson, portions: ReturnType<typeof homePortions>, meal: MealType): number | null => {
  const portion = portions?.meals[meal]
  return portion ? Math.round(portion.macros.kcal + (person.addedMacros[meal]?.kcal ?? 0)) : null
}

// Las kcal que tendría esa comida con esa opción, ya ajustada al día de la persona. null sin objetivo o si la hace fuera.
export function optionKcal(view: DayView, person: DayPerson, meal: MealType, option: DietOption): number | null {
  if (person.awayMeals.includes(meal)) return null
  const menu = withOption(person.planMenu, meal, option, person.exclusions, view)
  return kcalOf(person, homePortions(view, person, meal, menu), meal)
}

// La opción que había en una comida al abrir la pantalla: la de la casa o, si `userId` no es null, la de esa persona.
export type SwitchOrigin = { optionId: string; userId: string | null }

export type Move = { meal: MealType; from: number; to: number }
export type Rebalance = { userId: string; name: string; moves: Move[] }

// Qué otras comidas pendientes se han movido desde que se cambió `meal`, comparando el día de ahora con el mismo día y la
// opción de antes. Las registradas, fuera y libres no cuentan.
export function rebalance(
  view: DayView,
  confirmations: MealConfirmation[],
  date: string,
  meal: MealType,
  origin: SwitchOrigin,
  people: DayPerson[],
): Rebalance[] {
  const current = view.menu.find((entry) => entry.meal === meal)?.option?.id
  const affected = (person: DayPerson) =>
    origin.userId === null
      ? person.planMenu.find((entry) => entry.meal === meal)?.option?.id === current
      : person.member.userId === origin.userId
  const before = (person: DayPerson): DayPerson => {
    if (!affected(person)) return person
    const entry = person.planMenu.find((candidate) => candidate.meal === meal)
    const option = entry?.slot.options.find((candidate) => candidate.id === origin.optionId)
    if (!option || entry?.option?.id === option.id) return person
    return { ...person, planMenu: withOption(person.planMenu, meal, option, person.exclusions, view) }
  }
  const previousPeople = view.people.map(before)
  const previous: DayView = { ...view, people: previousPeople }

  return people.flatMap((person): Rebalance[] => {
    const { userId, displayName } = person.member
    const old = previousPeople.find((item) => item.member.userId === userId)
    if (!old || old === view.people.find((item) => item.member.userId === userId)) return []
    if (hasLog(confirmations, date, meal, userId) || person.awayMeals.includes(meal)) return []
    const now = homePortions(view, person, meal)
    const then = homePortions(previous, old, meal)
    const moves = MEAL_ORDER.flatMap((other): Move[] => {
      const entry = view.menu.find((item) => item.meal === other)
      if (other === meal || !entry || entry.isFree || person.awayMeals.includes(other)) return []
      if (hasLog(confirmations, date, other, userId)) return []
      const from = kcalOf(person, then, other)
      const to = kcalOf(person, now, other)
      return from !== null && to !== null && Math.abs(to - from) >= MIN_MOVE_KCAL ? [{ meal: other, from, to }] : []
    })
    return moves.length > 0 ? [{ userId, name: displayName, moves }] : []
  })
}
