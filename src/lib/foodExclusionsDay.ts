// Las exclusiones de cada persona en un día (issue 244), con la regla de la olla: lo «para varios días» de un plato solo
// cambia si lo excluyen todos los que comen de él ese día o de su tanda.
import { personMenu, type MenuEntry } from '@/lib/dayMenu'
import type { Catalog } from '@/lib/dayPortions'
import { exclusionMap, potExclusions, type ExclusionMap, type PersonExclusions } from '@/lib/foodExclusions'
import type { DayData } from '@/lib/today'

type Data = Pick<DayData, 'members' | 'plan' | 'exclusions'>

export function personExclusions(data: Data, house: MenuEntry[], date: string, catalog: Catalog): (userId: string) => PersonExclusions | undefined {
  const list = data.exclusions ?? []
  if (list.length === 0) return () => undefined
  const byUser = new Map(data.members.map(({ userId }): [string, ExclusionMap] => [userId, exclusionMap(list, userId)]))
  const isAway = (userId: string, day: string, meal: string) =>
    data.plan.away.some((item) => item.userId === userId && item.date === day && item.meal === meal)
  const menus = data.members.map(({ userId }) => ({ userId, menu: personMenu(house, data.plan.personChoices, date, userId) }))
  const eats = (entry: MenuEntry, dishId: string) => entry.option?.items.some((item) => item.dishId === dishId) ?? false

  const dishIds = new Set(menus.flatMap(({ menu }) => menu.flatMap((entry) => entry.option?.items.flatMap((item) => item.dishId ?? []) ?? [])))
  const pot = new Map<string, ExclusionMap>()
  for (const dishId of dishIds) {
    if (!catalog.dishes.get(dishId)?.ingredients.some((ingredient) => ingredient.basis === 'batch')) continue
    // Las comidas de otros días de sus tandas de este día.
    const batchMeals = data.plan.batches
      .filter((batch) => batch.dishId === dishId && batch.meals.some((meal) => meal.date === date))
      .flatMap((batch) => batch.meals.filter((meal) => meal.date !== date))
    const diners = menus.filter(
      ({ userId, menu }) =>
        menu.some((entry) => eats(entry, dishId) && !isAway(userId, date, entry.meal)) ||
        batchMeals.some((meal) => !isAway(userId, meal.date, meal.meal)),
    )
    pot.set(dishId, potExclusions(diners.map((diner) => diner.userId), byUser))
  }
  return (userId) => ({ own: byUser.get(userId) ?? new Map(), pot })
}
