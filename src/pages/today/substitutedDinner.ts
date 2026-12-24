import { mealFoodIds } from '@/lib/mealNeeds'
import type { DayView } from '@/lib/dayView'

export type SubstitutedDinner = {
  original: string
  // Lo de la cena que tocaba que está fuera del congelador.
  outside: { itemId: string; name: string }[]
}

export function substitutedDinner(view: DayView, userId: string): SubstitutedDinner | null {
  if (!view.people.find((person) => person.member.userId === userId)?.substituted?.includes('dinner')) return null
  const entry = view.uncompensated?.people.find((person) => person.member.userId === userId)?.menu.find((item) => item.meal === 'dinner')
  if (!entry?.option) return null
  const foods = mealFoodIds(entry, view.catalog)
  const dishes = new Set(entry.option.items.flatMap((item) => item.dishId ?? []))
  const outside = view.stock.flatMap((item) => {
    if (item.location === 'freezer' || item.quantity <= 0) return []
    const food = item.foodId !== null && foods.has(item.foodId) ? view.catalog.foods.get(item.foodId) : undefined
    const dish = item.dishId !== null && dishes.has(item.dishId) ? view.catalog.dishes.get(item.dishId) : undefined
    const name = food?.name ?? dish?.name
    return name ? [{ itemId: item.id, name }] : []
  })
  return { original: entry.option.name, outside }
}
