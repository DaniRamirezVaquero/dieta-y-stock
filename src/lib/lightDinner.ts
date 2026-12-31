import { personalEntry } from '@/lib/foodExclusions'
import type { LightDinner, LightItem } from '@/lib/compensationApply'
import type { MenuEntry } from '@/lib/dayMenu'
import { estimatedServingG, SHORTFALL_SHOW_G } from '@/lib/dayPortions'
import type { DayPerson, DayView } from '@/lib/dayView'
import type { DietOption } from '@/lib/diets'
import type { Food } from '@/lib/foods'
import { freeGrams } from '@/lib/lightDinnerStock'
import { dishServing } from '@/lib/mealOther'
import { addMacros, gramsOf, macrosOfGrams, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import { normalizeSearch } from '@/lib/text'

// La cena ligera (issue 169): qué se cena, con lo que hay libre en casa (lightDinnerStock.ts), cuando ni aligerando todo cuadra el día. Puro y sin
// catálogo propio: primero las opciones propias de cena marcadas y, si no, fruta o algo magro que se come sin cocinar.

// Tope del plato magro cuando falta proteína y no quedan kcal.
export const LIGHT_DINNER_MAX_KCAL = 250
// Hueco a partir del cual merece completar con otra cosa, para no saltar de la cena en sus mínimos a casi nada.
const FILL_MIN_KCAL = 80
const DEFAULT_STEP_G = 50
const OWN_STEP_G = 5
const MAX_FOOD_G = 300
const DEFAULT_FRUIT_G = 150
const DEFAULT_SERVING_G = 125
// Por debajo de esto de su ración, una opción propia ya no es ella.
const OWN_MIN_FACTOR = 0.5
const PROTEIN_KCAL_PER_G = 4
const LEAN_PROTEIN_SHARE = 0.35
const LEAN_MIN_PROTEIN_G = 6
const LEAN_MAX_ITEMS = 2
const FRUIT_MAX_KCAL_100G = 100

// Magro y listo para comer, por el nombre: no hay una marca para esto en los alimentos.
const READY_LEAN = /skyr|yogur|queso (fresco|batido|cottage)|cottage|requeson|kefir|pavo|jamon (cocido|york)|atun/
const FRUIT =
  /^(fruta|manzana|pera|platano|banana|naranja|mandarina|kiwi|fresa|fresones|arandano|frambuesa|melocoton|nectarina|ciruela|uva|melon|sandia|pina|cereza|albaricoque|mango|papaya)/

export const lightMacros = (view: Pick<DayView, 'catalog'>, items: LightItem[]): Macros =>
  items.reduce((sum, item) => {
    const food = view.catalog.foods.get(item.foodId)
    return food ? addMacros(sum, macrosOfGrams(food, item.grams)) : sum
  }, ZERO_MACROS)

const portionUnit = (food: Food) => food.units.find((unit) => unit.id === food.portionUnitId) ?? null

// La cantidad práctica más cercana a `raw` sin pasar de `maxG` (ni de lo que hay): unidades enteras o de 50 en 50 g.
function portion(view: DayView, food: Food, raw: number, minG: number, maxG: number): LightItem | null {
  const top = Math.min(maxG, freeGrams(view, food))
  const unit = portionUnit(food)
  if (unit) {
    const most = Math.floor(top / unit.grams + 1e-9)
    if (most < 1) return null
    const units = Math.min(most, Math.max(1, Math.round(raw / unit.grams)))
    return { foodId: food.id, grams: units * unit.grams, units }
  }
  const step = food.portionStepG ?? DEFAULT_STEP_G
  const most = Math.floor(top / step + 1e-9) * step
  if (most < minG || most <= 0) return null
  return { foodId: food.id, grams: Math.min(most, Math.max(minG, Math.round(raw / step) * step)), units: null }
}

const usualG = (food: Food): number => estimatedServingG(food) ?? DEFAULT_SERVING_G
const leanMaxG = (food: Food): number => Math.min(food.maxServingG ?? MAX_FOOD_G, MAX_FOOD_G, 2 * usualG(food))
const leanMinG = (food: Food): number => Math.min(DEFAULT_STEP_G, leanMaxG(food))
const fruitPieceG = (food: Food): number => portionUnit(food)?.grams ?? DEFAULT_FRUIT_G
const usable = (food: Food) => !food.isStaple && !food.household && food.kcal > 0

const byName = (a: Food, b: Food) => a.name.localeCompare(b.name, 'es')

function leanFoods(view: DayView): Food[] {
  return [...view.catalog.foods.values()]
    .filter(
      (food) =>
        usable(food) &&
        food.protein >= LEAN_MIN_PROTEIN_G &&
        (food.protein * PROTEIN_KCAL_PER_G) / food.kcal >= LEAN_PROTEIN_SHARE &&
        READY_LEAN.test(normalizeSearch(food.name)) &&
        freeGrams(view, food) > 0,
    )
    .sort((a, b) => b.protein / b.kcal - a.protein / a.kcal || byName(a, b))
}

function fruits(view: DayView): Food[] {
  const genericLast = (food: Food) => (/^fruta/.test(normalizeSearch(food.name)) ? 1 : 0)
  return [...view.catalog.foods.values()]
    .filter((food) => usable(food) && food.kcal <= FRUIT_MAX_KCAL_100G && FRUIT.test(normalizeSearch(food.name)) && freeGrams(view, food) > 0)
    .sort((a, b) => genericLast(a) - genericLast(b) || byName(a, b))
}

// Algo magro que quepa en `capKcal` y cubra lo que se pueda de `protein` gramos.
function leanPlate(view: DayView, protein: number, capKcal: number): LightItem[] {
  const items: LightItem[] = []
  let left = capKcal
  let need = protein
  for (const food of leanFoods(view)) {
    if (items.length >= LEAN_MAX_ITEMS || need <= SHORTFALL_SHOW_G) break
    const byKcal = (left * 100) / food.kcal
    const item = portion(view, food, (need * 100) / food.protein, leanMinG(food), Math.min(leanMaxG(food), byKcal))
    if (!item) continue
    items.push(item)
    const macros = macrosOfGrams(food, item.grams)
    left -= macros.kcal
    need -= macros.protein
  }
  return items
}

function fruitPlate(view: DayView, budgetKcal: number): LightItem[] {
  for (const food of fruits(view)) {
    const piece = fruitPieceG(food)
    const byKcal = (Math.max(0, budgetKcal) * 100) / food.kcal
    // Al menos una pieza y como mucho dos.
    const item = portion(view, food, Math.max(piece, byKcal), Math.min(100, piece), Math.min(2 * piece, Math.max(piece, byKcal)))
    if (item) return [item]
  }
  return []
}

// Completa hasta el presupuesto con otra cosa, si queda hueco de sobra.
function filled(view: DayView, items: LightItem[], budgetKcal: number, candidates: Food[], maxG: (food: Food) => number): LightItem[] {
  const room = budgetKcal - lightMacros(view, items).kcal
  if (room < FILL_MIN_KCAL) return items
  for (const food of candidates) {
    if (items.some((item) => item.foodId === food.id)) continue
    const byKcal = (room * 100) / food.kcal
    const item = portion(view, food, byKcal, Math.min(DEFAULT_STEP_G, maxG(food)), Math.min(maxG(food), byKcal))
    if (item) return [...items, item]
  }
  return items
}

function fromStock(view: DayView, budgetKcal: number, missingProtein: number): LightItem[] {
  const fruitMax = (food: Food) => 2 * fruitPieceG(food)
  if (missingProtein > SHORTFALL_SHOW_G) {
    const lean = leanPlate(view, missingProtein, Math.max(budgetKcal, LIGHT_DINNER_MAX_KCAL))
    if (lean.length > 0) return filled(view, lean, budgetKcal, fruits(view), fruitMax)
  }
  const fruit = fruitPlate(view, budgetKcal)
  if (fruit.length > 0) return filled(view, fruit, budgetKcal, leanFoods(view), leanMaxG)
  // Sin fruta en casa: una ración de algo magro.
  const food = leanFoods(view)[0]
  if (!food) return []
  const kcal = Math.min(LIGHT_DINNER_MAX_KCAL, Math.max(budgetKcal, (usualG(food) * food.kcal) / 100))
  const item = portion(view, food, (kcal * 100) / food.kcal, leanMinG(food), Math.min(leanMaxG(food), (kcal * 100) / food.kcal))
  return item ? [item] : []
}

// Las cantidades de la ración normal de una opción: las de sus platos para esa persona y las de sus alimentos.
function ownLines(view: DayView, person: DayPerson, entry: MenuEntry, option: DietOption): { foodId: string; grams: number }[] | null {
  const lines: { foodId: string; grams: number }[] = []
  // Los sueltos en su versión de quien cena; los platos ya los personaliza `dishServing`.
  for (const item of personalEntry({ ...entry, option }, person.exclusions, view.catalog).option?.items ?? []) {
    if (item.dishId !== null) {
      const serving = dishServing(view, person, entry, item.dishId)
      if (!serving) return null
      lines.push(...serving.lines.map(({ foodId, grams }) => ({ foodId, grams })))
      continue
    }
    const food = item.foodId === null ? undefined : view.catalog.foods.get(item.foodId)
    if (!food) return null
    const grams = item.amount === null ? (food.isStaple ? null : estimatedServingG(food)) : gramsOf(item.amount, item.unitGrams)
    if (grams !== null) lines.push({ foodId: food.id, grams })
  }
  return lines
}

// Encoge la ración hasta `capKcal` y hasta lo que haya libre; null si habría que dejarla en menos de la mitad.
function fitOwn(view: DayView, lines: { foodId: string; grams: number }[], capKcal: number): LightItem[] | null {
  const merged = new Map<string, number>()
  for (const line of lines) merged.set(line.foodId, (merged.get(line.foodId) ?? 0) + line.grams)
  const full = lightMacros(view, [...merged].map(([foodId, grams]) => ({ foodId, grams, units: null }))).kcal
  const foods = view.catalog.foods
  const stocked = [...merged].map(([foodId, grams]) => {
    const food = foods.get(foodId)
    return food ? freeGrams(view, food) / grams : 0
  })
  const factor = Math.min(1, full > capKcal ? capKcal / full : 1, ...stocked)
  if (factor < OWN_MIN_FACTOR) return null
  const items: LightItem[] = []
  for (const [foodId, grams] of merged) {
    const food = foods.get(foodId)
    if (!food) return null
    const free = freeGrams(view, food)
    const unit = portionUnit(food)
    const scaled = grams * factor
    if (unit) {
      const units = Math.min(Math.floor(free / unit.grams + 1e-9), Math.max(1, Math.floor(scaled / unit.grams + 0.25)))
      if (units < 1) return null
      items.push({ foodId, grams: units * unit.grams, units })
      continue
    }
    const wanted = factor === 1 ? Math.round(scaled) : Math.floor(scaled / OWN_STEP_G) * OWN_STEP_G
    const rounded = Math.max(1, Math.min(wanted, Math.floor(free)))
    if (rounded > free) return null
    items.push({ foodId, grams: rounded, units: null })
  }
  return items.some((item) => !view.catalog.foods.get(item.foodId)?.isStaple) ? items : null
}

function ownDinner(view: DayView, person: DayPerson, entry: MenuEntry, budgetKcal: number, missingProtein: number): LightDinner | null {
  const marked = new Set(view.lightDinnerIds)
  const cap = Math.max(budgetKcal, LIGHT_DINNER_MAX_KCAL)
  const found = entry.slot.allOptions.flatMap((option) => {
    if (!option.ownOptionId || !marked.has(option.ownOptionId) || option.id === entry.option?.id) return []
    const lines = ownLines(view, person, entry, option)
    const items = lines && fitOwn(view, lines, cap)
    return items ? [{ name: option.name, items, macros: lightMacros(view, items) }] : []
  })
  // Con proteína pendiente, la que más dé; si no, la que mejor llene el presupuesto.
  const score = (item: (typeof found)[number]) =>
    missingProtein > SHORTFALL_SHOW_G ? -item.macros.protein : Math.abs(budgetKcal - item.macros.kcal)
  const best = found.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name, 'es'))[0]
  return best ? { name: best.name, items: best.items } : null
}

// «Yogur natural», «Yogur natural con manzana», «Yogur natural con queso batido y manzana».
function plateName(view: DayView, items: LightItem[]): string {
  const [first, ...rest] = items.map((item) => view.catalog.foods.get(item.foodId)?.name ?? '')
  const others = rest.map((name) => name.toLocaleLowerCase('es'))
  return others.length === 0 ? first : `${first} con ${others.join(' y ')}`
}

export type LightDinnerRequest = {
  view: DayView
  person: DayPerson
  entry: MenuEntry
  // Kcal que dejarían el día justo en el objetivo (puede ser negativo).
  budgetKcal: number
  // Proteína que le falta al día sin la cena.
  missingProtein: number
}

export function proposeLightDinner({ view, person, entry, budgetKcal, missingProtein }: LightDinnerRequest): LightDinner | null {
  const own = ownDinner(view, person, entry, budgetKcal, missingProtein)
  if (own) return own
  // De la despensa, nada de lo que no come (issue 244).
  const foods = new Map([...view.catalog.foods].filter(([id]) => !person.exclusions?.own.has(id)))
  const items = fromStock({ ...view, catalog: { ...view.catalog, foods } }, budgetKcal, missingProtein)
  return items.length > 0 ? { name: plateName(view, items), items } : null
}
