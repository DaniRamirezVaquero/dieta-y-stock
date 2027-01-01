// Las exclusiones de cada persona en un día (issue 244), con la regla de la olla: lo «para varios días» de un plato solo
// cambia si lo excluyen todos los que comen de él ese día o de su tanda.
import { buildDayMenu, personMenu, plannedOption, type MenuEntry } from '@/lib/dayMenu'
import type { Catalog } from '@/lib/dayPortions'
import { exclusionMap, potExclusions, type ExclusionMap, type PersonExclusions } from '@/lib/foodExclusions'
import type { DayData } from '@/lib/today'

type Data = Pick<DayData, 'members' | 'plan' | 'exclusions' | 'diets' | 'dietsById'>

export function personExclusions(data: Data, house: MenuEntry[], date: string, catalog: Catalog): (userId: string) => PersonExclusions | undefined {
  const list = data.exclusions ?? []
  if (list.length === 0) return () => undefined
  const byUser = new Map(data.members.map(({ userId }): [string, ExclusionMap] => [userId, exclusionMap(list, userId)]))
  const isAway = (userId: string, day: string, meal: string) =>
    data.plan.away.some((item) => item.userId === userId && item.date === day && item.meal === meal)
  const menusByDay = new Map<string, Array<{ userId: string; menu: MenuEntry[] }>>()
  const menusOf = (day: string) => {
    const cached = menusByDay.get(day)
    if (cached) return cached
    const ofHouse = day === date ? house : buildDayMenu(data.dietsById, data.diets, day, plannedOption(data.plan.choices, day))
    const menus = data.members.map(({ userId }) => ({ userId, menu: personMenu(ofHouse, data.plan.personChoices, day, userId, data.dietsById) }))
    menusByDay.set(day, menus)
    return menus
  }
  const eats = (entry: MenuEntry, dishId: string) => entry.option?.items.some((item) => item.dishId === dishId) ?? false

  const dishIds = new Set(menusOf(date).flatMap(({ menu }) => menu.flatMap((entry) => entry.option?.items.flatMap((item) => item.dishId ?? []) ?? [])))
  const pot = new Map<string, ExclusionMap>()
  for (const dishId of dishIds) {
    if (!catalog.dishes.get(dishId)?.ingredients.some((ingredient) => ingredient.basis === 'batch')) continue
    // Con tanda, las comidas de la tanda (las mismas se mire desde la fecha que se mire); sin ella, las del día.
    const batchMeals = data.plan.batches
      .filter((batch) => batch.dishId === dishId && batch.meals.some((meal) => meal.date === date))
      .flatMap((batch) => batch.meals)
    const meals = batchMeals.length > 0 ? batchMeals : menusOf(date).flatMap(({ menu }) => menu.map(({ meal }) => ({ date, meal })))
    const diners = data.members.filter(({ userId }) =>
      meals.some((meal) => {
        const entry = menusOf(meal.date)
          .find((item) => item.userId === userId)
          ?.menu.find((item) => item.meal === meal.meal)
        return entry !== undefined && eats(entry, dishId) && !isAway(userId, meal.date, meal.meal)
      }),
    )
    pot.set(dishId, potExclusions(diners.map((diner) => diner.userId), byUser))
  }
  return (userId) => ({ own: byUser.get(userId) ?? new Map(), pot })
}
