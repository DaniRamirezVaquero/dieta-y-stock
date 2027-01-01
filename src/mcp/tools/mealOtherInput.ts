import type { MenuEntry } from '@/lib/dayMenu'
import type { DayPerson, DayView } from '@/lib/dayView'
import { dishServing, type OtherItem } from '@/lib/mealOther'
import { preparedByDish } from '@/lib/stockView'
import { catalogFood } from './mealAdjust'
import { pick } from './shoppingWrite'

// «Otra cosa» por el MCP (issue 477): de nombres a las mismas cosas que apunta la app (mealOther.ts).

export type OtherInput = {
  alimento?: string
  plato?: string
  sobras?: string
  gramos?: number
  raciones?: number
  ingredientes?: Array<{ alimento: string; gramos: number }>
}

// Devuelve el motivo (texto) si algo no se puede apuntar.
export function otherItems(
  view: DayView,
  person: DayPerson,
  entry: MenuEntry,
  wanted: OtherInput[],
): OtherItem[] | string {
  const items: OtherItem[] = []
  const prepared = preparedByDish(view.stock)
  const dishes = [...view.catalog.dishes.values()]
  for (const [index, input] of wanted.entries()) {
    const key = `o${index + 1}`
    if (input.alimento !== undefined) {
      const food = catalogFood(view.catalog, input.alimento)
      if (typeof food === 'string') return food
      if (input.gramos === undefined) return `¿Cuántos gramos de «${food.name}»?`
      items.push({ key, kind: 'food', foodId: food.id, grams: input.gramos })
    } else if (input.sobras !== undefined) {
      const dish = pick(dishes.filter((item) => (prepared.get(item.id) ?? 0) > 0), input.sobras, 'entre las sobras de casa')
      if (typeof dish === 'string') return dish
      items.push({ key, kind: 'leftover', dishId: dish.id, servings: input.raciones ?? 1 })
    } else {
      const dish = pick(dishes, input.plato ?? '', 'entre los platos')
      if (typeof dish === 'string') return `${dish} Si no existe, créalo antes con crear_plato.`
      const serving = dishServing(view, person, entry, dish.id)
      if (!serving) return `No puedo calcular la ración de «${dish.name}».`
      const lines = serving.lines.map((line) => ({ ...line, key: `${key}:${line.key}` }))
      for (const change of input.ingredientes ?? []) {
        const line = pick(lines, change.alimento, `en «${dish.name}»`)
        if (typeof line === 'string') return line
        line.grams = change.gramos
      }
      items.push({ key, kind: 'dish', dishId: dish.id, lines })
    }
  }
  return items
}
