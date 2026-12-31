import { mainsOf, mergeMains, percentages } from '@/lib/cookingCard'
import type { MenuEntry } from '@/lib/dayMenu'
import { fixedLines, type Catalog, type DayPortions } from '@/lib/dayPortions'
import type { MainKind } from '@/lib/mainKinds'
import { normalizeSearch } from '@/lib/text'

// Cómo se reparte cada alimento de una comida cocinada para varios (issue 365).
export type FoodShare = {
  key: string
  foodId: string
  name: string
  mainKind: MainKind | null
  people: Array<{ userId: string; grams: number; pct: number }>
}
// `rest`: hay además ingredientes por ración que son iguales para todos.
export type ServingSplit = { shares: FoodShare[]; rest: boolean }

type Eaten = { name: string; main: boolean; grams: number[] }

const SAME_GRAMS = 0.5

// Las principales por persona y lo fijo por ración (sin básicos, «a gusto» ni lo de la tanda) sumados por alimento.
// Lo fijo igual para todos no hace falta repartirlo: solo se anota que hay resto.
// `entries`: la versión de la comida de cada persona de `portions`, como en `buildCookingCard`.
export function buildServingSplit(entry: MenuEntry, portions: DayPortions[], catalog: Catalog, entries: MenuEntry[] = portions.map(() => entry)): ServingSplit {
  const foods = new Map<string, Eaten>()
  const add = (foodId: string, name: string, person: number, grams: number, main: boolean) => {
    const food = foods.get(foodId) ?? { name, main: false, grams: portions.map(() => 0) }
    food.grams[person] += grams
    food.main ||= main
    foods.set(foodId, food)
  }

  portions.forEach((person, index) => {
    const mains = mainsOf(person, entry.meal)
    for (const foodId of new Set(mains.map((item) => item.foodId))) {
      const merged = mergeMains(mains.filter((item) => item.foodId === foodId))!
      add(foodId, merged.foodName, index, merged.grams, true)
    }
  })
  entries.forEach((own, index) => {
    for (const line of fixedLines(own, catalog)) {
      if (line.amount === null || line.isStaple || line.basis === 'batch') continue
      add(line.foodId, line.foodName, index, line.grams ?? line.amount, false)
    }
  })

  const shares: FoodShare[] = []
  let rest = false
  for (const [foodId, food] of foods) {
    if (!food.grams.some((grams) => grams > 0)) continue
    if (!food.main && food.grams.every((grams) => Math.abs(grams - food.grams[0]) < SAME_GRAMS)) {
      rest = true
      continue
    }
    const pcts = percentages(food.grams)
    shares.push({
      key: foodId,
      foodId,
      name: food.name,
      mainKind: catalog.foods.get(foodId)?.mainKind ?? null,
      people: portions.map((person, index) => ({ userId: person.userId, grams: food.grams[index], pct: pcts[index] })),
    })
  }
  return { shares, rest }
}

// El reparto en palabras, solo entre dos personas.
export function sharePhrase(people: Array<{ name: string; pct: number }>): string | null {
  if (people.length !== 2) return null
  const [first, second] = people
  if (first.pct === second.pct) return 'A partes iguales'
  const { name, pct } = first.pct > second.pct ? first : second
  if (pct === 100) return `Solo para ${name}`
  if (pct <= 56) return `Casi a medias, algo más para ${name}`
  if (pct <= 63) return `Un poco más de la mitad para ${name}`
  if (pct <= 68) return `Unos dos tercios para ${name}`
  if (pct < 80) return `Algo más de dos tercios para ${name}`
  return `Casi todo para ${name}`
}

const SCOOPS_PER_PERSON = 4
const SCOOP_TOLERANCE = 1.5

// `total` cucharones repartidos por mayor resto, con al menos uno para quien come.
function deal(total: number, pcts: number[]): number[] {
  const exact = pcts.map((pct) => (total * pct) / 100)
  const counts = exact.map((value, index) => Math.max(Math.floor(value), pcts[index] > 0 ? 1 : 0))
  const dealt = () => counts.reduce((sum, value) => sum + value, 0)
  const owed = (index: number) => exact[index] - counts[index]
  while (dealt() < total) {
    const next = counts.reduce((best, _, index) => (owed(index) > owed(best) ? index : best), 0)
    counts[next] += 1
  }
  while (dealt() > total) {
    const next = counts.reduce((best, count, index) => (count > 1 && (counts[best] <= 1 || owed(index) < owed(best)) ? index : best), 0)
    counts[next] -= 1
  }
  return counts
}

// Cucharones enteros por persona: el menor total que clava los porcentajes (±1,5 puntos) y, si ninguno, el más fiel.
export function scoops(pcts: number[]): number[] {
  const eaters = pcts.filter((pct) => pct > 0).length
  const max = SCOOPS_PER_PERSON * Math.max(pcts.length, 2)
  let best: { counts: number[]; error: number } | null = null
  for (let total = Math.max(eaters, 1); total <= max; total++) {
    const counts = deal(total, pcts)
    const error = Math.max(...counts.map((count, index) => Math.abs((count / total) * 100 - pcts[index])))
    if (error <= SCOOP_TOLERANCE) return counts
    if (!best || error < best.error) best = { counts, error }
  }
  return best!.counts
}

const POT_DISHES = [
  'lentejas', 'potaje', 'puchero', 'cocido', 'sopa', 'crema de', 'pure', 'guiso', 'estofado', 'fabada', 'alubias',
  'judias blancas', 'judias pintas', 'caldo', 'salmorejo', 'gazpacho', 'cazuela', 'emblanco',
]

// Platos de cuchara: la comida se sirve de la olla con cucharón.
export const servedFromPot = (dishNames: string[]): boolean =>
  dishNames.some((name) => POT_DISHES.some((start) => normalizeSearch(name).startsWith(start)))
