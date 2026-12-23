// Mejora 87: usar lo que ya hay en casa en otra forma (espárragos congelados por frescos). Solo entre alimentos de un
// grupo que una persona ha confirmado, y solo si además se acepta usarlo.
import type { Food } from '@/lib/foods'
import { normalizeSearch } from '@/lib/text'

export type FoodSwap = { foodId: string; useFoodId: string; accepted: boolean; rejectedGrams: number }

// Palabras que cambian la forma, no la base.
const FORM_WORDS = new Set(
  ['congelado', 'congelada', 'ultracongelado', 'ultracongelada', 'fresco', 'fresca', 'bote', 'lata', 'conserva', 'plana', 'redonda', 'asado', 'asada', 'troceado', 'troceada', 'natural', 'de', 'en', 'al'],
)

// «Judías verdes planas» y «Judía verde redonda» → «judia verd».
export function baseName(name: string): string {
  return normalizeSearch(name)
    .split(/[^a-z0-9ñ]+/)
    .map((word) => word.replace(/(es|s)$/, ''))
    .filter((word) => word !== '' && !FORM_WORDS.has(word) && !FORM_WORDS.has(`${word}a`) && !FORM_WORDS.has(`${word}o`) && !FORM_WORDS.has(`${word}e`))
    .map((word) => word.replace(/e$/, ''))
    .join(' ')
}

// El alimento que parece el mismo en otra forma, para proponer juntarlos al crear uno nuevo.
export function suggestEquivalent(name: string, foods: Iterable<Food>, selfId?: string): Food | null {
  const base = baseName(name)
  if (base === '') return null
  return [...foods].find((food) => food.id !== selfId && !food.household && baseName(food.name) === base) ?? null
}

// Los demás alimentos del grupo de uno.
export function equivalentsOf(food: Food, foods: Iterable<Food>): Food[] {
  const group = food.equivalenceGroup
  return group ? [...foods].filter((other) => other.id !== food.id && other.equivalenceGroup === group) : []
}

const sameGroup = (foods: ReadonlyMap<string, Food>, a: string, b: string): boolean => {
  const group = foods.get(a)?.equivalenceGroup
  return Boolean(group) && group === foods.get(b)?.equivalenceGroup
}

// Alimento pedido → el que se usa en su lugar: aceptadas y que siguen en el mismo grupo.
export function acceptedSwaps(swaps: readonly FoodSwap[], foods: ReadonlyMap<string, Food>): Map<string, string> {
  return new Map(
    swaps.filter((swap) => swap.accepted && sameGroup(foods, swap.foodId, swap.useFoodId)).map((swap) => [swap.foodId, swap.useFoodId]),
  )
}

// Gramos que el equivalente puede cubrir, en comidas enteras y en orden de fecha: lo propio cubre las primeras y, de
// las demás, cada una va entera o no va. Sin desglose por comida (un extra), cuenta como una sola.
export function wholeMealsCovered(uses: ReadonlyArray<{ date: string; grams: number }>, needed: number, own: number, available: number): number {
  const meals = uses.length > 0 ? [...uses].sort((a, b) => a.date.localeCompare(b.date)).map((use) => use.grams) : [needed]
  let ownLeft = own
  let left = available
  let covered = 0
  for (const grams of meals) {
    if (ownLeft + 0.01 >= grams) {
      ownLeft -= grams
      continue
    }
    const missing = grams - ownLeft
    if (missing > left + 0.01) break
    covered += missing
    left -= missing
    ownLeft = 0
  }
  return Math.round(covered * 100) / 100
}
