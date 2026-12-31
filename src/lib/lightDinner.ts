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

// La cena ligera (issues 169 y 274): qué se cena, con lo que hay libre en casa (lightDinnerStock.ts), cuando ni aligerando
// todo cuadra el día. Puro, determinista y sin catálogo propio: primero las opciones propias de cena marcadas y, detrás,
// las que se montan juntando proteína con verdura (o fruta) y, si cabe en el objetivo, algo de hidrato o grasa.

// Tope de la cena ligera aunque no queden kcal.
export const LIGHT_DINNER_MAX_KCAL = 250
const DEFAULT_STEP_G = 50
const OWN_STEP_G = 5
const MAX_FOOD_G = 300
const DEFAULT_FRUIT_G = 150
const DEFAULT_SERVING_G = 125
const VEGETABLE_G = 200
const CARB_G = 50
const FAT_G = 20
const MIN_EXTRA_G = 10
// Por debajo de esto de su ración, una opción propia ya no es ella.
const OWN_MIN_FACTOR = 0.5
const PROTEIN_KCAL_PER_G = 4
const LEAN_PROTEIN_SHARE = 0.35
const LEAN_MIN_PROTEIN_G = 6
const FRUIT_MAX_KCAL_100G = 100
const VEGETABLE_MAX_KCAL_100G = 60

// No hay una marca en los alimentos para saber qué son: se mira el nombre.
// Lácteos que se toman en dulce: van con fruta (y cereal o frutos secos). El resto de fuentes de proteína, con verdura.
const SWEET_DAIRY = /skyr|yogur|kefir|queso (fresco )?batido|requeson/
const POWDER = /whey|proteina (en polvo|aislada)|isolate/
const FRUIT =
  /^(fruta|manzana|pera|platano|banana|naranja|mandarina|kiwi|fresa|fresones|arandano|frambuesa|melocoton|nectarina|ciruela|uva|melon|sandia|pina|cereza|albaricoque|mango|papaya)/
const VEGETABLE =
  /^(verdura|ensalada|lechuga|canonigo|rucula|escarola|tomate|pepino|pimiento|zanahoria|calabacin|calabaza|berenjena|judias? verde|espinaca|acelga|champinon|seta|brocoli|coliflor|col\b|repollo|esparrago|puerro|alcachofa|menestra|gazpacho)/
const NOT_A_SIDE = /frito|salsa|zumo|mermelada|seco/
const SMALL_CARB = /^(pan|patata|boniato|arroz|quinoa|cuscus)\b/
const CEREAL = /^(avena|copos de avena|muesli|granola)/
const SMALL_FAT = /^(aguacate|nuez|nueces|almendra|avellana|pistacho|anacardo|aceituna)/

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

type Pools = { proteins: Food[]; vegetables: Food[]; fruits: Food[]; carbs: Food[]; cereals: Food[]; fats: Food[] }

// Lo libre en casa, repartido por el papel que puede hacer en el plato.
function pools(view: DayView): Pools {
  const free = [...view.catalog.foods.values()].filter((food) => usable(food) && freeGrams(view, food) > 0).sort(byName)
  const named = (pattern: RegExp) => free.filter((food) => pattern.test(normalizeSearch(food.name)))
  const side = (pattern: RegExp, maxKcal: number) =>
    named(pattern).filter((food) => food.kcal <= maxKcal && !NOT_A_SIDE.test(normalizeSearch(food.name)))
  const generic = (food: Food) => (/^fruta/.test(normalizeSearch(food.name)) ? 1 : 0)
  return {
    proteins: free.filter(
      (food) =>
        food.protein >= LEAN_MIN_PROTEIN_G &&
        (food.protein * PROTEIN_KCAL_PER_G) / food.kcal >= LEAN_PROTEIN_SHARE &&
        !POWDER.test(normalizeSearch(food.name)),
    ),
    vegetables: side(VEGETABLE, VEGETABLE_MAX_KCAL_100G),
    fruits: side(FRUIT, FRUIT_MAX_KCAL_100G).sort((a, b) => generic(a) - generic(b) || byName(a, b)),
    carbs: named(SMALL_CARB).filter((food) => !/rallado|harina/.test(normalizeSearch(food.name))),
    cereals: named(CEREAL),
    fats: named(SMALL_FAT),
  }
}

// Una sola fruta: al menos una pieza y como mucho dos.
function fruitAlone(view: DayView, food: Food, budgetKcal: number): LightItem | null {
  const piece = fruitPieceG(food)
  const byKcal = (Math.max(0, budgetKcal) * 100) / food.kcal
  return portion(view, food, Math.max(piece, byKcal), Math.min(100, piece), Math.min(2 * piece, Math.max(piece, byKcal)))
}

// El acompañamiento pequeño de hidrato o grasa: solo si cabe entero en lo que queda hasta el objetivo.
function extraFor(view: DayView, candidates: { food: Food; grams: number }[], roomKcal: number): LightItem | null {
  for (const { food, grams } of candidates) {
    const free = freeGrams(view, food)
    const unit = portionUnit(food)
    if (unit && free < unit.grams) continue
    const amount = unit ? unit.grams : Math.min(grams, Math.floor(free))
    if (amount < MIN_EXTRA_G || macrosOfGrams(food, amount).kcal > roomKcal) continue
    return { foodId: food.id, grams: amount, units: unit ? 1 : null }
  }
  return null
}

type Plate = { items: LightItem[]; main: string; side: string | null }

// Proteína con su acompañamiento (verdura, o fruta si es un lácteo) y, si cabe, el extra.
function proteinPlate(view: DayView, protein: Food, side: Food | null, pool: Pools, request: Numbers): Plate | null {
  const { budgetKcal, missingProtein, capKcal } = request
  const sweet = SWEET_DAIRY.test(normalizeSearch(protein.name))
  const sideItem =
    side &&
    (sweet
      ? portion(view, side, fruitPieceG(side), Math.min(100, fruitPieceG(side)), fruitPieceG(side))
      : portion(view, side, VEGETABLE_G, DEFAULT_STEP_G, VEGETABLE_G))
  if (side && !sideItem) return null
  const base = sideItem ? [sideItem] : []
  const byKcal = (Math.max(0, capKcal - lightMacros(view, base).kcal) * 100) / protein.kcal
  const wanted = missingProtein > SHORTFALL_SHOW_G ? (missingProtein * 100) / protein.protein : usualG(protein)
  const main = portion(view, protein, wanted, leanMinG(protein), Math.min(leanMaxG(protein), byKcal))
  if (!main) return null
  const items = [main, ...base]
  const small = (foods: Food[], grams: number) => foods.map((food) => ({ food, grams }))
  const extras = sweet ? [...small(pool.cereals, CARB_G / 2), ...small(pool.fats, FAT_G)] : [...small(pool.carbs, CARB_G), ...small(pool.fats, FAT_G)]
  const extra = extraFor(
    view,
    extras.filter(({ food }) => !items.some((item) => item.foodId === food.id)),
    Math.min(budgetKcal, capKcal) - lightMacros(view, items).kcal,
  )
  return { items: extra ? [...items, extra] : items, main: protein.id, side: side?.id ?? null }
}

type Numbers = { budgetKcal: number; missingProtein: number; capKcal: number }

function plates(view: DayView, numbers: Numbers): Plate[] {
  const pool = pools(view)
  const built = pool.proteins.flatMap((protein) => {
    const sides = SWEET_DAIRY.test(normalizeSearch(protein.name)) ? pool.fruits : pool.vegetables
    return (sides.length > 0 ? sides : [null]).flatMap((side) => proteinPlate(view, protein, side, pool, numbers) ?? [])
  })
  // Con la proteína cubierta (o sin ninguna fuente en casa), también vale la fruta sola.
  if (numbers.missingProtein > SHORTFALL_SHOW_G && built.length > 0) return built
  return [
    ...built,
    ...pool.fruits.flatMap((food): Plate[] => {
      const item = fruitAlone(view, food, numbers.budgetKcal)
      return item ? [{ items: [item], main: food.id, side: null }] : []
    }),
  ]
}

// Lo que identifica una combinación: qué alimentos lleva, no cuánto.
export const dinnerKey = ({ items }: Pick<LightDinner, 'items'>): string =>
  items
    .map((item) => item.foodId)
    .sort()
    .join('|')

// Las combinaciones ordenadas: la mejor primero y, detrás, la que menos repita proteína y acompañamiento.
function builtDinners(view: DayView, numbers: Numbers, maxKcal: number): LightDinner[] {
  const { budgetKcal, missingProtein } = numbers
  const found = plates(view, numbers)
    .map((plate) => ({ ...plate, name: plateName(view, plate.items), macros: lightMacros(view, plate.items) }))
    .filter((plate) => plate.macros.kcal < maxKcal && plate.macros.kcal <= numbers.capKcal + SHORTFALL_SHOW_G)
  // Con proteína pendiente, la que más dé (hasta cubrirla) con menos kcal; si no, la que mejor llene el presupuesto.
  const score = (plate: (typeof found)[number]): [number, number] =>
    missingProtein > SHORTFALL_SHOW_G
      ? [-Math.min(Math.round(plate.macros.protein), Math.round(missingProtein)), plate.macros.kcal]
      : [Math.abs(budgetKcal - plate.macros.kcal), -plate.macros.protein]
  const left = found.sort((a, b) => {
    const [first, second] = score(a)
    const [otherFirst, otherSecond] = score(b)
    return first - otherFirst || second - otherSecond || a.name.localeCompare(b.name, 'es')
  })
  const used = new Map<string, number>()
  const times = (id: string | null) => (id === null ? 0 : (used.get(id) ?? 0))
  const seen = new Set<string>()
  const ordered: LightDinner[] = []
  while (left.length > 0) {
    let best = 0
    for (let index = 1; index < left.length; index++) {
      const a = left[index]
      const b = left[best]
      if (times(a.main) < times(b.main) || (times(a.main) === times(b.main) && times(a.side) < times(b.side))) best = index
    }
    const [plate] = left.splice(best, 1)
    const key = dinnerKey(plate)
    if (seen.has(key)) continue
    seen.add(key)
    used.set(plate.main, times(plate.main) + 1)
    if (plate.side) used.set(plate.side, times(plate.side) + 1)
    ordered.push({ name: plate.name, items: plate.items })
  }
  return ordered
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

function ownDinners(view: DayView, person: DayPerson, entry: MenuEntry, numbers: Numbers, maxKcal: number): LightDinner[] {
  const { budgetKcal, missingProtein, capKcal } = numbers
  const marked = new Set(view.lightDinnerIds)
  const found = entry.slot.allOptions.flatMap((option) => {
    if (!option.ownOptionId || !marked.has(option.ownOptionId) || option.id === entry.option?.id) return []
    const lines = ownLines(view, person, entry, option)
    const items = lines && fitOwn(view, lines, capKcal)
    if (!items) return []
    const macros = lightMacros(view, items)
    return macros.kcal < maxKcal ? [{ name: option.name, items, macros }] : []
  })
  // Con proteína pendiente, la que más dé; si no, la que mejor llene el presupuesto.
  const score = (item: (typeof found)[number]) =>
    missingProtein > SHORTFALL_SHOW_G ? -item.macros.protein : Math.abs(budgetKcal - item.macros.kcal)
  return found.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name, 'es')).map(({ name, items }) => ({ name, items }))
}

// «Yogur natural», «Yogur natural con manzana», «Atún con judías verdes y tomate».
export function plateName(view: Pick<DayView, 'catalog'>, items: LightItem[]): string {
  const [first = '', ...rest] = items.map((item) => view.catalog.foods.get(item.foodId)?.name ?? '')
  const others = rest.map((name) => name.toLocaleLowerCase('es'))
  if (others.length === 0) return first
  const last = others.pop()
  return `${first} con ${others.length > 0 ? `${others.join(', ')} y ${last}` : last}`
}

// Lo que se puede poner en la cena de esta persona: lo de la casa sin lo que no come (issue 244).
export function dinnerView(view: DayView, person: DayPerson): DayView {
  const foods = new Map([...view.catalog.foods].filter(([id]) => !person.exclusions?.own.has(id)))
  return { ...view, catalog: { ...view.catalog, foods } }
}

export type LightDinnerRequest = {
  view: DayView
  person: DayPerson
  entry: MenuEntry
  // Kcal que dejarían el día justo en el objetivo (puede ser negativo).
  budgetKcal: number
  // Proteína que le falta al día sin la cena.
  missingProtein: number
  // La cena ligera tiene que quedar por debajo de esto (lo que ocupa la del plan ya aligerada).
  maxKcal?: number
}

export type LightDinnerChoices = { own: LightDinner[]; built: LightDinner[] }

export function lightDinnerChoices({ view, person, entry, budgetKcal, missingProtein, maxKcal = Infinity }: LightDinnerRequest): LightDinnerChoices {
  const numbers = { budgetKcal, missingProtein, capKcal: Math.max(budgetKcal, LIGHT_DINNER_MAX_KCAL) }
  const own = ownDinners(view, person, entry, numbers, maxKcal)
  const keys = new Set(own.map(dinnerKey))
  return { own, built: builtDinners(dinnerView(view, person), numbers, maxKcal).filter((dinner) => !keys.has(dinnerKey(dinner))) }
}

export function proposeLightDinner(request: LightDinnerRequest): LightDinner | null {
  const { own, built } = lightDinnerChoices(request)
  return own[0] ?? built[0] ?? null
}
