// Lo que una persona de la casa no come (issue 244). La dieta es común: aquí se saca, para una persona, la versión de una
// comida con el alimento cambiado por su sustituto o quitado. La entrada personalizada lleva sus platos (`entry.dishes`,
// mismos ids de plato e ingrediente) y la opción original (`option.base`), así que se puede volver a personalizar para
// cualquiera sin acumular cambios. Todo puro.
import type { MenuEntry } from '@/lib/dayMenu'
import type { Catalog } from '@/lib/dayPortions'
import type { DietItem } from '@/lib/diets'
import { isMainRole, type Dish, type DishIngredient } from '@/lib/dishes'
import type { Food } from '@/lib/foods'
import { gramsOf } from '@/lib/nutrition'

export type FoodExclusion = { userId: string; foodId: string; substituteFoodId: string | null }
// Alimento que no come → sustituto (null = ninguno, se quita).
export type ExclusionMap = ReadonlyMap<string, string | null>
export type PersonExclusions = {
  own: ExclusionMap
  // Por plato, lo que se cambia en lo «para varios días»: solo lo que excluyen todos los de esa olla.
  pot: ReadonlyMap<string, ExclusionMap>
}
export type EntryChanges = { removed: string[]; replaced: Array<{ from: string; to: string }> }

const EMPTY: ExclusionMap = new Map()

export const exclusionMap = (list: readonly FoodExclusion[], userId: string): ExclusionMap =>
  new Map(list.filter((item) => item.userId === userId).map((item) => [item.foodId, item.substituteFoodId]))

// Lo que excluyen todos los de `userIds`; el sustituto, el del primero que ponga uno que todos ellos comen.
export function potExclusions(userIds: readonly string[], byUser: ReadonlyMap<string, ExclusionMap>): ExclusionMap {
  const [first, ...rest] = userIds.map((userId) => byUser.get(userId) ?? EMPTY)
  if (!first) return EMPTY
  return new Map(
    [...first.keys()]
      .filter((foodId) => rest.every((map) => map.has(foodId)))
      .map((foodId) => {
        const all = [first, ...rest]
        const substitute = all.map((map) => map.get(foodId) ?? null).find((id) => id !== null && all.every((map) => !map.has(id)))
        return [foodId, substitute ?? null]
      }),
  )
}

// El sustituto que de verdad vale: uno del catálogo que esa persona sí come.
function substituteOf(map: ExclusionMap, foodId: string, foods: ReadonlyMap<string, Food>): Food | null {
  const id = map.get(foodId)
  return id && !map.has(id) ? (foods.get(id) ?? null) : null
}

function swapIngredient(ingredient: DishIngredient, map: ExclusionMap, foods: ReadonlyMap<string, Food>): DishIngredient[] {
  if (!map.has(ingredient.foodId)) return [ingredient]
  const food = substituteOf(map, ingredient.foodId, foods)
  if (!food) return []
  const swapped = {
    ...ingredient,
    foodId: food.id,
    foodName: food.name,
    replaces: ingredient.foodName,
    unitId: null,
    unitName: null,
    unitGrams: null,
    // El corte es de la pareja plato + alimento.
    prep: null,
  }
  // Una principal se calcula con los rangos del sustituto; lo demás va con los mismos gramos.
  if (isMainRole(ingredient.role)) return [{ ...swapped, amount: null, minAmount: null, maxAmount: null }]
  return [{ ...swapped, amount: ingredient.amount === null ? null : gramsOf(ingredient.amount, ingredient.unitGrams) }]
}

// Si se quita una principal, las que quedan de su papel se reparten su parte.
function reshare(before: DishIngredient[], after: DishIngredient[]): DishIngredient[] {
  const kept = new Set(after.map((item) => item.id))
  return after.map((item) => {
    if (!isMainRole(item.role) || !before.some((other) => other.role === item.role && !kept.has(other.id))) return item
    const total = after.reduce((sum, other) => (other.role === item.role ? sum + other.share : sum), 0)
    return total > 0 ? { ...item, share: (item.share * 100) / total } : item
  })
}

export function personalDish(dish: Dish, own: ExclusionMap, pot: ExclusionMap, foods: ReadonlyMap<string, Food>): Dish {
  const mapOf = (ingredient: DishIngredient) => (ingredient.basis === 'batch' ? pot : own)
  if (!dish.ingredients.some((ingredient) => mapOf(ingredient).has(ingredient.foodId))) return dish
  const ingredients = dish.ingredients.flatMap((ingredient) => swapIngredient(ingredient, mapOf(ingredient), foods))
  return { ...dish, ingredients: reshare(dish.ingredients, ingredients) }
}

// Un alimento suelto de la opción. Con papel (principal) el motor pone los gramos del sustituto.
function swapItem(item: DietItem, own: ExclusionMap, foods: ReadonlyMap<string, Food>): DietItem[] {
  if (item.dishId !== null || item.foodId === null || !own.has(item.foodId)) return [item]
  const food = substituteOf(own, item.foodId, foods)
  if (!food) return []
  const amount = item.mainRole || item.amount === null ? item.amount : gramsOf(item.amount, item.unitGrams)
  return [{ ...item, foodId: food.id, name: food.name, amount, unitName: null, unitGrams: null, replaces: item.name }]
}

export function personalEntry(entry: MenuEntry, exclusions: PersonExclusions | undefined, catalog: Catalog): MenuEntry {
  if (!entry.option) return entry
  const base = entry.option.base ?? entry.option
  const own = exclusions?.own ?? EMPTY
  const items = base.items.flatMap((item) => swapItem(item, own, catalog.foods))
  const dishes = new Map(
    base.items.flatMap((item) => {
      const dish = item.dishId === null ? undefined : catalog.dishes.get(item.dishId)
      if (!dish) return []
      const personal = personalDish(dish, own, exclusions?.pot.get(dish.id) ?? EMPTY, catalog.foods)
      return personal === dish ? [] : [[dish.id, personal] as const]
    }),
  )
  const changed = dishes.size > 0 || items.length !== base.items.length || items.some((item, index) => item !== base.items[index])
  if (!changed) {
    if (!entry.dishes && !entry.option.base) return entry
    const { dishes: _dishes, ...rest } = entry
    return { ...rest, option: base }
  }
  return { ...entry, option: { ...base, items, base }, dishes }
}

// El plato tal como lo come quien tiene esa entrada.
export const dishOf = (entry: MenuEntry, catalog: Catalog, dishId: string): Dish | undefined =>
  entry.dishes?.get(dishId) ?? catalog.dishes.get(dishId)

// Lo mismo para dos personas que comen igual la misma opción.
export function sameVariant(a: MenuEntry, b: MenuEntry): boolean {
  if (!a.option?.base && !b.option?.base) return true
  return signature(a) === signature(b)
}

const signature = (entry: MenuEntry): string =>
  JSON.stringify([
    entry.option?.items.map((item) => [item.id, item.foodId, item.amount]),
    [...(entry.dishes ?? [])].map(([id, dish]) => [id, dish.ingredients.map((item) => [item.id, item.foodId])]),
  ])

// «Sin X» y «Y en vez de X» de la entrada personalizada de alguien.
export function entryChanges(entry: MenuEntry, catalog: Catalog): EntryChanges {
  const changes: EntryChanges = { removed: [], replaced: [] }
  const base = entry.option?.base
  if (!base || !entry.option) return changes
  const note = (from: string, to: string | null) => {
    if (to === null) {
      if (!changes.removed.includes(from)) changes.removed.push(from)
    } else if (!changes.replaced.some((item) => item.from === from && item.to === to)) changes.replaced.push({ from, to })
  }
  for (const item of base.items) {
    if (item.dishId === null) {
      const now = entry.option.items.find((other) => other.id === item.id)
      if (!now) note(item.name, null)
      else if (now.foodId !== item.foodId) note(item.name, now.name)
      continue
    }
    const before = catalog.dishes.get(item.dishId)
    const after = dishOf(entry, catalog, item.dishId)
    if (!before || !after) continue
    for (const ingredient of before.ingredients) {
      const now = after.ingredients.find((other) => other.id === ingredient.id)
      if (!now) note(ingredient.foodName, null)
      else if (now.foodId !== ingredient.foodId) note(ingredient.foodName, now.foodName)
    }
  }
  return changes
}
