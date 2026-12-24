// Qué se come de cada dieta: las opciones marcadas, el elegido de cada «o» y el café con leche del desayuno.
// Se resuelve al leer (toDiet), así Hoy, Plan, la compra, los avisos y la confirmación solo ven lo marcado.
import type { MealType } from '@/lib/dietLabels'
import type { BreakfastDrink, DietItem, DietOption, DietSlot, ItemGroup } from '@/lib/diets'

export type RawItem = DietItem & { altGroup: number | null; selected: boolean }
export type RawOption = {
  id: string
  name: string
  description: string | null
  selected: boolean
  own: boolean
  // Fase 67: la opción propia de la casa de la que viene esta fila; archived = propia cuya opción de la casa se borró.
  ownOptionId?: string | null
  archived?: boolean
  items: RawItem[]
}
export type RawSlot = Omit<DietSlot, 'options' | 'allOptions'> & { options: RawOption[] }

// Comidas en las que se pueden marcar varias opciones; en el almuerzo y la cena se elige una.
export const LIGHT_MEALS: MealType[] = ['breakfast', 'mid_morning', 'snack']
export const DEFAULT_MILK_G = 150
const DRINK_ID = 'drink-'
// El café con leche lo añade la app: no es un elemento de la opción.
export const isDrinkItem = (item: DietItem): boolean => item.id.startsWith(DRINK_ID)
export const NO_DRINK: BreakfastDrink = {
  coffeeFoodId: null,
  coffeeName: null,
  milkFoodId: null,
  milkName: null,
  milkGrams: DEFAULT_MILK_G,
  chosen: false,
}

const drinkItem = (id: string, foodId: string, name: string, amount: number | null): DietItem => ({
  id,
  dishId: null,
  foodId,
  name,
  amount,
  unitName: null,
  unitGrams: null,
})

// Café (sin cantidad) y leche (milkGrams g por persona) al final de una opción de desayuno. Ids sintéticos: no
// existen en la base de datos.
export function drinkItems(optionId: string, drink: BreakfastDrink): DietItem[] {
  const items: DietItem[] = []
  if (drink.coffeeFoodId) {
    items.push(drinkItem(`${DRINK_ID}coffee:${optionId}`, drink.coffeeFoodId, drink.coffeeName ?? 'Café', null))
  }
  if (drink.milkFoodId) {
    items.push(drinkItem(`${DRINK_ID}milk:${optionId}`, drink.milkFoodId, drink.milkName ?? 'Leche', drink.milkGrams))
  }
  return items
}

const plainItem = (item: RawItem): DietItem => ({
  id: item.id,
  dishId: item.dishId,
  foodId: item.foodId,
  name: item.name,
  amount: item.amount,
  unitName: item.unitName,
  unitGrams: item.unitGrams,
  ...(item.mainRole ? { mainRole: item.mainRole } : {}),
})

// Los «o» de una opción, en el orden en que aparecen. Si un grupo no tuviera ninguno elegido, manda el primero.
export function itemGroups(items: RawItem[]): ItemGroup[] {
  const groups = [...new Set(items.flatMap((item) => (item.altGroup === null ? [] : [item.altGroup])))]
  return groups.map((group) => {
    const alternatives = items.filter((item) => item.altGroup === group)
    const chosen = alternatives.find((item) => item.selected) ?? alternatives[0]
    return { group, alternatives: alternatives.map(plainItem), selectedId: chosen.id }
  })
}

// Elementos sin «o» más el elegido de cada grupo, en su posición.
export function eatenItems(items: RawItem[]): DietItem[] {
  const chosen = new Set(itemGroups(items).map((group) => group.selectedId))
  return items.filter((item) => item.altGroup === null || chosen.has(item.id)).map(plainItem)
}

export function resolveOption(raw: RawOption, meal: MealType, drink: BreakfastDrink): DietOption {
  const drinks = meal === 'breakfast' ? drinkItems(raw.id, drink) : []
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description,
    selected: raw.selected,
    own: raw.own,
    ...(raw.ownOptionId ? { ownOptionId: raw.ownOptionId } : {}),
    ...(raw.archived ? { archived: true } : {}),
    items: [...eatenItems(raw.items), ...drinks],
    itemGroups: itemGroups(raw.items),
  }
}

// options = las marcadas; si un bloque no tuviera ninguna (la base lo impide), todas.
export function resolveSlot(raw: RawSlot, drink: BreakfastDrink): DietSlot {
  const allOptions = raw.options.map((option) => resolveOption(option, raw.meal, drink))
  const marked = allOptions.filter((option) => option.selected)
  return { ...raw, options: marked.length > 0 ? marked : allOptions, allOptions }
}
