import { MEAL_ORDER, type MealType, type RotationWeek, type Weekday } from '@/lib/dietLabels'
import type { Diet, DietItem } from '@/lib/diets'
import type { Dish } from '@/lib/dishes'
import { nameTokens } from '@/lib/foodNames'

// Un sitio de la dieta donde sale un alimento. `week`/`weekday` nulos = «todas las semanas» / «todos los días».
export type Appearance = {
  week: RotationWeek | null
  weekday: Weekday | null
  meal: MealType
  // Plato por el que sale (null si el alimento va suelto en la opción).
  dishName: string | null
  optionName: string
  // false si la opción está descartada o es la alternativa no elegida de un «o».
  selected: boolean
}

// Alimentos de la dieta (sueltos y dentro de platos), sin repetir, para sugerirlos en el buscador.
export function dietFoods(diet: Diet, dishes: ReadonlyMap<string, Dish>): Array<{ id: string; name: string }> {
  const found = new Map<string, string>()
  for (const slot of diet.slots) {
    for (const option of slot.allOptions) {
      for (const item of optionItems(option)) {
        if (item.item.foodId) found.set(item.item.foodId, item.item.name)
        for (const ingredient of dishes.get(item.item.dishId ?? '')?.ingredients ?? []) found.set(ingredient.foodId, ingredient.foodName)
      }
    }
  }
  return [...found].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

// Los alimentos cuyas palabras empiezan por lo escrito («pollo», «yogur nat», «nuece»).
export function matchFoods<T extends { name: string }>(foods: readonly T[], query: string): T[] {
  const wanted = nameTokens(query)
  if (wanted.length === 0) return []
  return foods.filter((food) => {
    const tokens = nameTokens(food.name)
    return wanted.every((word) => tokens.some((token) => token.startsWith(word)))
  })
}

type Found = { item: DietItem; chosen: boolean }

// Elementos de una opción: lo que se come y las alternativas de cada «o», con la marca de si es la elegida.
function optionItems(option: Diet['slots'][number]['allOptions'][number]): Found[] {
  const result = new Map<string, Found>()
  for (const item of option.items) result.set(item.id, { item, chosen: true })
  for (const group of option.itemGroups) {
    for (const alternative of group.alternatives) {
      if (!result.has(alternative.id)) result.set(alternative.id, { item: alternative, chosen: alternative.id === group.selectedId })
    }
  }
  return [...result.values()]
}

const rank = (value: number | null) => value ?? 0

export function foodAppearances(diet: Diet, foodId: string, dishes: ReadonlyMap<string, Dish>): Appearance[] {
  const appearances: Appearance[] = []
  for (const slot of diet.slots) {
    for (const option of slot.allOptions) {
      for (const { item, chosen } of optionItems(option)) {
        const dish = item.dishId ? dishes.get(item.dishId) : undefined
        const viaDish = dish?.ingredients.some((ingredient) => ingredient.foodId === foodId) ?? false
        if (item.foodId !== foodId && !viaDish) continue
        const duplicate = appearances.some(
          (other) => other.week === slot.week && other.weekday === slot.weekday && other.meal === slot.meal && other.optionName === option.name && other.dishName === (viaDish ? dish!.name : null),
        )
        if (duplicate) continue
        appearances.push({
          week: slot.week,
          weekday: slot.weekday,
          meal: slot.meal,
          dishName: viaDish ? dish!.name : null,
          optionName: option.name,
          selected: option.selected && chosen,
        })
      }
    }
  }
  return appearances.sort(
    (a, b) => rank(a.week) - rank(b.week) || rank(a.weekday) - rank(b.weekday) || MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal),
  )
}
