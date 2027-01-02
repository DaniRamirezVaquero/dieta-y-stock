import { fixedLines, type Catalog } from '@/lib/dayPortions'
import type { MenuEntry } from '@/lib/dayMenu'
import type { DayView } from '@/lib/dayView'
import { mealGroups, personEntry } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { addMacros, asInDish, macrosOfGrams, subtractMacros, type Macros } from '@/lib/nutrition'
import { isPresent } from '@/lib/foodPresence'
import type { Food } from '@/lib/foods'

export const BY_EYE_FIELD_MIN_KCAL = 40

export type ByEyeItem = { foodId: string; name: string; grams: number; kcal: number; field: boolean }

const collator = new Intl.Collator('es')

export function byEyeOfMeal({
  entry,
  catalog,
  diners,
  mainFoodIds,
}: {
  entry: MenuEntry
  catalog: Catalog
  diners: number
  mainFoodIds: ReadonlySet<string>
}): ByEyeItem[] {
  const items = new Map<string, { name: string; grams: number; kcal: number; counts: boolean }>()

  for (const line of fixedLines(entry, catalog)) {
    const food = catalog.foods.get(line.foodId)
    if (!food || food.stockMode !== 'presence' || line.grams === null || line.isStaple || mainFoodIds.has(food.id)) continue

    const grams = line.grams / (line.basis === 'batch' ? Math.max(1, diners) : 1)
    const macros = macrosOfGrams(line.dishId === null ? food : asInDish(food), grams)
    const current = items.get(food.id) ?? { name: food.name, grams: 0, kcal: 0, counts: false }
    current.grams += grams
    current.kcal += macros.kcal
    current.counts ||= line.counts
    items.set(food.id, current)
  }

  return [...items].map(([foodId, item]) => ({
    foodId,
    name: item.name,
    grams: item.grams,
    kcal: item.kcal,
    field: item.counts && item.kcal >= BY_EYE_FIELD_MIN_KCAL,
  })).sort((a, b) => collator.compare(a.name, b.name))
}

export type ByEyePerson = { userId: string; grams: number; dishGrams: number; unit: { name: string; gramsPer: number } | null }
export type ByEyeRow = { foodId: string; name: string; stockMode: 'presence' | 'by_pack'; canFinish: boolean; people: ByEyePerson[] }

export function byEyeRows(view: DayView, meal: MealType, eaters: string[], excluded: ReadonlySet<string> = new Set()): ByEyeRow[] {
  const grouped = new Map<string, { name: string; stockMode: 'presence' | 'by_pack'; people: Map<string, ByEyePerson> }>()
  for (const group of mealGroups(view, meal, eaters)) {
    const add = (userId: string, foodId: string, grams: number, unit: ByEyePerson['unit'], inDish: boolean) => {
      const food = view.catalog.foods.get(foodId)
      if (!food || (food.stockMode !== 'presence' && food.stockMode !== 'by_pack') || food.isStaple || excluded.has(foodId)) return
      const row = grouped.get(foodId) ?? { name: food.name, stockMode: food.stockMode, people: new Map<string, ByEyePerson>() }
      const person = row.people.get(userId) ?? { userId, grams: 0, dishGrams: 0, unit }
      person.grams += grams
      if (inDish) person.dishGrams += grams
      if (person.unit === null && unit !== null) person.unit = unit
      row.people.set(userId, person)
      grouped.set(foodId, row)
    }
    for (const person of group.people) {
      const own = personEntry(group.entry, person, view.catalog)
      // Issues 290 y 356: un suelto «a ojo» y «a gusto» también gana fila, con sus gramos estimados;
      // corregirlos o quitarlo ajusta los macros como cualquier fila «a ojo».
      for (const line of fixedLines(own, view.catalog)) {
        const food = view.catalog.foods.get(line.foodId)
        const planned = line.grams ?? line.estimatedG
        if (!food || (food.stockMode !== 'presence' && food.stockMode !== 'by_pack') || line.isStaple || food.isStaple || planned === null || excluded.has(food.id)) continue
        const unit = line.unitName && line.amount !== null && line.amount > 0 && line.grams !== null ? { name: line.unitName, gramsPer: line.grams / line.amount } : null
        // Las tandas se reparten entre todos los que confirman esta comida, igual que diners de ConfirmMealForm.
        const grams = planned / (line.basis === 'batch' ? Math.max(1, eaters.length) : 1)
        add(person.member.userId, food.id, grams, unit, line.dishId !== null)
      }
    }
    for (const person of group.people) {
      for (const main of person.portions?.meals[meal]?.mains ?? []) {
        const unit = main.unitName && main.units !== null && main.units > 0 ? { name: main.unitName, gramsPer: main.grams / main.units } : null
        add(person.member.userId, main.foodId, main.grams, unit, !main.loose)
      }
    }
  }
  return [...grouped].map(([foodId, row]) => ({
    foodId, name: row.name, stockMode: row.stockMode,
    canFinish: row.stockMode === 'presence' ? isPresent(view.presence, foodId) : view.stock.some((item) => item.foodId === foodId && item.quantity > 0),
    people: eaters.flatMap((userId) => row.people.has(userId) ? [row.people.get(userId)!] : []),
  })).sort((a, b) => collator.compare(a.name, b.name))
}

export function adjustMacros(macros: Macros, food: Food, plannedGrams: number, grams: number, dishShare = 0): Macros {
  const delta = macrosOfGrams(asInDish(food, dishShare), Math.abs(grams - plannedGrams))
  return grams >= plannedGrams ? addMacros(macros, delta) : subtractMacros(macros, delta)
}
