// Qué se come de cada dieta: las opciones marcadas, el elegido de cada «o» y el café con leche del desayuno.
// Se resuelve al leer (toDiet), así Hoy, Plan, la compra, los avisos y la confirmación solo ven lo marcado.
import type { MealType } from '@/lib/dietLabels'
import { ownNameKey } from '@/lib/ownName'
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

// La bebida que le falta a un desayuno. Si la opción ya trae el café (alimento suelto), no se repite, ni tampoco la
// leche si la trae también; la leche sola no cuenta, que puede ser la de la receta (un porridge).
function missingDrinks(optionId: string, drink: BreakfastDrink, eaten: DietItem[]): DietItem[] {
  const loose = eaten.filter((item) => item.dishId === null)
  const brings = (foodId: string | null, name: string) =>
    loose.some((item) => item.foodId === foodId || ownNameKey(item.name) === ownNameKey(name))
  const drinks = drinkItems(optionId, drink)
  if (!drink.coffeeFoodId || !brings(drink.coffeeFoodId, drink.coffeeName ?? 'Café')) return drinks
  if (brings(drink.milkFoodId, drink.milkName ?? 'Leche')) return []
  return drinks.filter((item) => item.foodId !== drink.coffeeFoodId)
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
  const eaten = eatenItems(raw.items)
  const drinks = meal === 'breakfast' ? missingDrinks(raw.id, drink, eaten) : []
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description,
    selected: raw.selected,
    own: raw.own,
    ...(raw.ownOptionId ? { ownOptionId: raw.ownOptionId } : {}),
    ...(raw.archived ? { archived: true } : {}),
    items: [...eaten, ...drinks],
    itemGroups: itemGroups(raw.items),
  }
}

// Lo que hace que dos opciones sean la misma: nombre, ingredientes y cantidades (en cualquier orden).
const signature = (option: RawOption): string =>
  JSON.stringify([
    ownNameKey(option.name),
    option.items
      .map((item) =>
        JSON.stringify([item.dishId, item.foodId, item.amount, item.unitName, item.mainRole ?? null, item.altGroup]),
      )
      .sort(),
  ])

// Una opción por su id, o por el de la propia idéntica que no se enseña (lo ya elegido en «Plan» puede apuntar a ella).
export const findOption = (options: DietOption[], id: string | undefined): DietOption | undefined =>
  options.find((option) => option.id === id) ?? options.find((option) => option.twins?.some((twin) => twin.id === id))

// La fila de una opción propia de la casa en un bloque: la suya o la de la dieta idéntica que la sustituye.
export const findOwnRow = (options: DietOption[], ownOptionId: string): DietOption | undefined =>
  options.find((option) => option.ownOptionId === ownOptionId && !option.archived) ??
  options.find((option) => option.twins?.some((twin) => twin.ownOptionId === ownOptionId))

// options = las marcadas; si un bloque no tuviera ninguna (la base lo impide), todas. Una propia idéntica a una de la
// dieta no sale: queda apuntada en `twins` de la de la dieta, que sale también si la marcada era solo la propia.
export function resolveSlot(raw: RawSlot, drink: BreakfastDrink): DietSlot {
  const fromDiet = new Map(raw.options.filter((option) => !option.own).map((option) => [signature(option), option.id]))
  const twinOf = (option: RawOption) => (option.own ? fromDiet.get(signature(option)) : undefined)
  const allOptions = raw.options
    .filter((option) => twinOf(option) === undefined)
    .map((option): DietOption => {
      const twins = raw.options
        .filter((other) => twinOf(other) === option.id)
        .map((other) => ({ id: other.id, ownOptionId: other.ownOptionId ?? null, selected: other.selected }))
      const resolved = resolveOption(option, raw.meal, drink)
      return twins.length > 0 ? { ...resolved, twins } : resolved
    })
  // Las que entran por la propia van al final: no cambian la que toca sin elegir.
  const marked = [
    ...allOptions.filter((option) => option.selected),
    ...allOptions.filter((option) => !option.selected && option.twins?.some((twin) => twin.selected)),
  ]
  return { ...raw, options: marked.length > 0 ? marked : allOptions, allOptions }
}
