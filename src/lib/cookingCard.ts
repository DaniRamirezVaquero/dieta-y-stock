import type { MenuEntry } from '@/lib/dayMenu'
import {
  dishFixedLines,
  fixedLines,
  type Catalog,
  type DayPortions,
  type FixedLine,
  type MainPortion,
} from '@/lib/dayPortions'
import { shownQuantity, type ShownQuantity } from '@/lib/text'

export type CardLine = {
  // Único dentro de la ficha: el mismo alimento puede salir como principal y como fijo.
  key: string
  foodId: string
  name: string
  // La cantidad visible, con los gramos ocultos tras tocarla si va en unidad casera (mejora 129).
  total: ShownQuantity
  // Lo que se lleva cada persona (solo las principales, que cambian de una a otra); null si es igual para todos.
  // Sin ración para esa persona, la cantidad es null y se enseña un guion.
  perPerson: Array<{ userId: string; quantity: ShownQuantity | null }> | null
  note: 'batch' | 'to_taste' | null
}
export type PotShare = Array<{ userId: string; pct: number }>
export type CookingCard = {
  title: string
  lines: CardLine[]
  potShare: PotShare
  steps: Array<{ dishId: string; dish: string; steps: string[] }>
}

const PERCENT_TOTAL = 100
const EXACT_SCALE = 1e6
const TO_TASTE_TEXT = 'a gusto'

// «275 g» o «1½ puñados» con los 45 g ocultos tras tocar la unidad (mejora 129).
const quantityText = shownQuantity

const portionText = (portion: MainPortion): ShownQuantity =>
  portion.units === null
    ? quantityText(portion.grams, null, portion.grams)
    : quantityText(portion.units, portion.unitName, portion.grams)

// Reparte 100 en enteros proporcionales a los pesos (mayor resto); sin pesos, a partes iguales.
function percentages(weights: number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  // Se afinan los decimales para que 57,49999… cuente como 57,5 y los empates se resuelvan por orden.
  const exact = weights.map((weight) =>
    Math.round((total === 0 ? PERCENT_TOTAL / weights.length : (weight / total) * PERCENT_TOTAL) * EXACT_SCALE) / EXACT_SCALE,
  )
  const floors = exact.map(Math.floor)
  const missing = PERCENT_TOTAL - floors.reduce((sum, value) => sum + value, 0)
  const byRemainder = exact.map((value, index) => ({ index, remainder: value - floors[index] })).sort((a, b) => b.remainder - a.remainder)
  const bumped = new Set(byRemainder.slice(0, missing).map((item) => item.index))
  return floors.map((value, index) => value + (bumped.has(index) ? 1 : 0))
}

const mainsOf = (portions: DayPortions, meal: MenuEntry['meal']): MainPortion[] => portions.meals[meal]?.mains ?? []

// Lo que come una persona de un alimento: si es principal en varios platos, se suma.
function mergeMains(mains: MainPortion[]): MainPortion | undefined {
  if (mains.length === 0) return undefined
  const [first] = mains
  // El mismo alimento lleva siempre la misma unidad: todas las raciones tienen unidades o ninguna.
  const units = first.units === null ? null : mains.reduce((sum, item) => sum + (item.units as number), 0)
  return { ...first, grams: mains.reduce((sum, item) => sum + item.grams, 0), units }
}

function mainLines(entry: MenuEntry, portions: DayPortions[]): CardLine[] {
  const perPerson = portions.map((person) => ({ userId: person.userId, mains: mainsOf(person, entry.meal) }))
  const foods = new Map<string, MainPortion>()
  for (const person of perPerson) for (const main of person.mains) if (!foods.has(main.foodId)) foods.set(main.foodId, main)

  return [...foods.values()].map((first): CardLine => {
    const eaten = perPerson.map((person) => ({
      userId: person.userId,
      portion: mergeMains(person.mains.filter((main) => main.foodId === first.foodId)),
    }))
    const grams = eaten.reduce((sum, item) => sum + (item.portion?.grams ?? 0), 0)
    const units = eaten.reduce((sum, item) => sum + (item.portion?.units ?? 0), 0)
    return {
      key: `${first.foodId}-main`,
      foodId: first.foodId,
      name: first.foodName,
      total: first.units === null ? quantityText(grams, null, grams) : quantityText(units, first.unitName, grams),
      perPerson: eaten.map((item) => ({ userId: item.userId, quantity: item.portion ? portionText(item.portion) : null })),
      note: null,
    }
  })
}

// Lo fijo se fusiona por alimento y base: lo de cada ración suma entre sí, igual que lo de la tanda.
function fixedCardLines(fixed: FixedLine[], diners: number): CardLine[] {
  const merged = new Map<string, { line: FixedLine; amount: number | null; grams: number | null }>()
  for (const line of fixed) {
    const kind = line.amount === null ? 'to_taste' : line.basis === 'batch' ? 'batch' : 'serving'
    // La equivalencia forma parte de la clave: el mismo nombre con otros gramos por unidad no se funde.
    const key =
      kind === 'to_taste' ? `${line.foodId}-to_taste` : `${line.foodId}-${kind}-${line.unitName ?? 'g'}-${line.unitGrams ?? ''}`
    const previous = merged.get(key)
    merged.set(key, {
      line,
      amount: line.amount === null ? null : (previous?.amount ?? 0) + line.amount,
      grams: line.grams === null ? null : (previous?.grams ?? 0) + line.grams,
    })
  }
  return [...merged.entries()].map(([key, { line, amount, grams }]): CardLine => {
    const base = { key, foodId: line.foodId, name: line.foodName, perPerson: null }
    if (amount === null) return { ...base, total: { text: TO_TASTE_TEXT, gramsText: null }, note: 'to_taste' }
    // Sin gramos definidos para la unidad no hay equivalencia que enseñar (mejora 129).
    const equivalence = line.unitName !== null && line.unitGrams === null ? null : grams
    if (line.basis === 'batch') return { ...base, total: quantityText(amount, line.unitName, equivalence), note: 'batch' }
    return {
      ...base,
      total: quantityText(amount * diners, line.unitName, equivalence === null ? null : equivalence * diners),
      note: null,
    }
  })
}

// Peso de cada persona en la olla: sus principales y lo que llevan los platos por ración, más su parte de lo de la tanda.
// Los alimentos sueltos de la opción (pan, yogur) no van en la olla.
function potWeights(entry: MenuEntry, portions: DayPortions[], catalog: Catalog): number[] {
  const dishFixed = dishFixedLines(entry, catalog)
  const gramsOf = (lines: FixedLine[]) => lines.reduce((sum, line) => sum + (line.grams ?? 0), 0)
  const perServing = gramsOf(dishFixed.filter((line) => line.basis !== 'batch'))
  const batch = gramsOf(dishFixed.filter((line) => line.basis === 'batch'))
  return portions.map(
    (person) =>
      mainsOf(person, entry.meal).reduce((sum, main) => sum + (main.loose ? 0 : main.grams), 0) + perServing + batch / portions.length,
  )
}

// Ingredientes sumados para los comensales, reparto de la olla y pasos de cada plato de la comida.
export function buildCookingCard(entry: MenuEntry, portions: DayPortions[], catalog: Catalog): CookingCard {
  const pcts = percentages(potWeights(entry, portions, catalog))
  const dishes = (entry.option?.items ?? []).flatMap((item) => (item.dishId === null ? [] : (catalog.dishes.get(item.dishId) ?? [])))

  return {
    title: entry.option?.name ?? '',
    lines: [...mainLines(entry, portions), ...fixedCardLines(fixedLines(entry, catalog), portions.length)],
    potShare: portions.map((person, index) => ({ userId: person.userId, pct: pcts[index] })),
    steps: dishes.map((dish) => ({ dishId: dish.id, dish: dish.name, steps: dish.steps })),
  }
}

// Gramos de la olla que se lleva cada persona; el último se queda con el resto para que sumen el total.
export function potGrams(potWeightG: number, share: PotShare): Array<{ userId: string; grams: number }> {
  const total = Math.round(potWeightG)
  let assigned = 0
  return share.map((person, index) => {
    const grams = index === share.length - 1 ? total - assigned : Math.round((total * person.pct) / PERCENT_TOTAL)
    assigned += grams
    return { userId: person.userId, grams }
  })
}
