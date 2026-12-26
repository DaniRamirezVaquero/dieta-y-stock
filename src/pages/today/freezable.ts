import type { MenuEntry } from '@/lib/dayMenu'
import { mealGroups, personEntry } from '@/lib/dayView'
import { mealFoodIds } from '@/lib/mealNeeds'
import type { StockItem } from '@/lib/stock'
import type { DayView } from './useDayPortions'

// Qué se congela si nadie come: envases de la nevera de lo de esta comida (las opciones de todos) y sus platos
// preparados. También con toda la casa «Fuera» en el plan (por eso no vale `foodsOfMeal`, que entonces no devuelve nada).
export function freezable(entry: MenuEntry, day: DayView): StockItem[] {
  const everyone = day.people.map((person) => person.member.userId)
  const eaten = mealGroups(day, entry.meal, everyone).flatMap((group) => group.people.map((person) => personEntry(group.entry, person, day.catalog)))
  const entries = eaten.length > 0 ? eaten : [entry]
  const foods = new Set(entries.flatMap((eaten) => [...mealFoodIds(eaten, day.catalog)]))
  const dishes = new Set(
    entries.flatMap((eaten) => (eaten.option?.items ?? []).flatMap((item) => (item.dishId === null ? [] : [item.dishId]))),
  )
  return day.stock.filter(
    (item) =>
      item.location === 'fridge' &&
      ((item.foodId !== null && foods.has(item.foodId)) || (item.dishId !== null && dishes.has(item.dishId))),
  )
}
