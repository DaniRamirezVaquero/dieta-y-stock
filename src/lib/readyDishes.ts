import type { StorageLocation } from '@/lib/catalogLabels'
import { mealGroups, type DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { consumptionProposal } from '@/lib/mealConsumption'
import type { StockItem } from '@/lib/stock'

// Un plato de una opción con raciones preparadas en casa (#324). `enough`: cubren a todos los que faltan por comer.
export type ReadyDish = {
  dishId: string
  dishName: string
  enough: boolean
  // Raciones que hay en casa.
  servings: number
  // Quienes comen ese plato y aún no lo han apuntado.
  eaters: number
  locations: StorageLocation[]
  itemIds: string[]
}

// `allReady`: todos los platos de la opción salen de raciones preparadas, así que no hay nada que cocinar.
export type ReadyOption = { dishes: ReadyDish[]; allReady: boolean; dishCount: number }

const LOCATION_ORDER: StorageLocation[] = ['fridge', 'pantry', 'freezer']

// Por opción de la comida. Qué sale de raciones lo decide `consumptionProposal` (sus líneas de plato): así la ficha
// dice lo mismo que se descuenta al confirmar.
export function readyDishes(view: DayView & { stock: StockItem[] }, meal: MealType, date: string): Map<string, ReadyOption> {
  const logged = new Set(
    view.confirmations.filter((item) => item.date === date && item.meal === meal).flatMap((item) => item.logs.map((log) => log.userId)),
  )
  const eaters = view.people
    .filter((person) => !person.awayMeals.includes(meal) && !logged.has(person.member.userId))
    .map((person) => person.member.userId)
  if (eaters.length === 0) return new Map()
  const { lines } = consumptionProposal({ meal, view, eaters, stock: view.stock, batch: null, date, started: false })
  const covered = new Set(lines.flatMap((line) => ('dishId' in line.target ? [`${line.owner}|${line.target.dishId}`] : [])))
  // Lo que ya se llevan las otras opciones no queda para una que no llega.
  const taken = new Map<string, number>()
  for (const line of lines) {
    if ('dishId' in line.target) taken.set(line.target.dishId, (taken.get(line.target.dishId) ?? 0) + line.quantity)
  }

  return new Map(
    mealGroups(view, meal, eaters).map((group): [string, ReadyOption] => {
      const ids = group.people.map((person) => person.member.userId)
      const dishIds = [...new Set((group.entry.option?.items ?? []).flatMap((item) => (item.dishId === null ? [] : [item.dishId])))]
      const dishes = dishIds.flatMap((dishId): ReadyDish[] => {
        const items = view.stock.filter((item) => item.dishId === dishId && item.quantity > 0)
        const dish = view.catalog.dishes.get(dishId)
        if (!dish || items.length === 0) return []
        const enough = ids.every((userId) => covered.has(`${userId}|${dishId}`))
        const total = items.reduce((sum, item) => sum + item.quantity, 0)
        const servings = enough ? total : total - (taken.get(dishId) ?? 0)
        if (servings <= 0) return []
        return [
          {
            dishId,
            dishName: dish.name,
            enough,
            servings,
            eaters: ids.length,
            locations: LOCATION_ORDER.filter((where) => items.some((item) => item.location === where)),
            itemIds: items.map((item) => item.id),
          },
        ]
      })
      const allReady = dishIds.length > 0 && dishes.length === dishIds.length && dishes.every((dish) => dish.enough)
      return [group.entry.option?.id ?? '', { dishes, allReady, dishCount: dishIds.length }]
    }),
  )
}
