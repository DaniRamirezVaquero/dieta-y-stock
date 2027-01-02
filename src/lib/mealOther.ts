import { dishOf, personalEntry } from '@/lib/foodExclusions'
import type { MenuEntry } from '@/lib/dayMenu'
import { fixedLines } from '@/lib/dayPortions'
import type { DietItem } from '@/lib/diets'
import { homePortions, withoutShakeSwap, type DayPerson, type DayView } from '@/lib/dayView'
import { isMainRole, type Dish } from '@/lib/dishes'
import { portionRange } from '@/lib/dishSolver'
import { PERSON_MAX_GRAMS } from '@/lib/amountLimits'
import { MAX_SERVINGS } from '@/lib/mealConsumption'
import type { Food } from '@/lib/foods'
import type { ConsumptionLine } from '@/lib/mealLogs'
import { addMacros, asInDish, gramsOf, macrosOfGrams, scaleMacros, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import type { SearchOption } from '@/lib/optionSearch'
import { availableByFood, displayUnit, preparedByDish } from '@/lib/stockView'
import { pluralizeUnit } from '@/lib/text'
import { parseDecimal } from '@/lib/decimal'

// «Comí en casa, pero otra cosa» (fase 20): lo que una persona apunta en lugar de la opción del plan.
export type OtherLine = { key: string; foodId: string; name: string; grams: number; counts: boolean }
export type OtherItem =
  // `recommendedG`: la cantidad con que entró, calculada para cubrir el macro principal del alimento en esa comida.
  | { key: string; kind: 'food'; foodId: string; grams: number; recommendedG?: number }
  // Raciones enteras de un plato preparado que hay en el stock.
  | { key: string; kind: 'leftover'; dishId: string; servings: number }
  // Un plato de la biblioteca que se cocina ahora: sus ingredientes, con las cantidades de su ración.
  | { key: string; kind: 'dish'; dishId: string; lines: OtherLine[] }

const DEFAULT_GRAMS = 100
// Un básico (aceite, sal, especias) solo se ofrece al apuntar una comida si tiene calorías que importan: en la
// práctica el aceite (≈ 900 kcal/100 g). Las especias (250–375), el ajo, el vinagre, el café y la sal se usan en
// gramos sueltos y no entran.
export const STAPLE_KCAL_MIN = 400
const STAPLE_DEFAULT_G = 5
const SPOON = /cucharada/i

export const isCalorieStaple = (food: Food) => food.isStaple && food.kcal >= STAPLE_KCAL_MIN

// Lo que se echa por defecto de un básico con calorías: una cucharada (la unidad «cucharada» del alimento) o 5 g.
export function stapleGrams(food: Food): number {
  return food.units.find((unit) => SPOON.test(unit.name))?.grams ?? STAPLE_DEFAULT_G
}

// La cantidad con que entra un alimento nuevo al apuntarlo a mano, o null si no tiene una propia.
export function defaultAddedGrams(food: Food): number | null {
  return isCalorieStaple(food) ? stapleGrams(food) : null
}
const DECIMALS_FACTOR = 10
const round1 = (value: number) => Math.round(value * DECIMALS_FACTOR) / DECIMALS_FACTOR

type Serving = { lines: OtherLine[]; macros: Macros }

const dinersOf = (view: DayView) => Math.max(1, view.people.filter((person) => person.portions !== null).length)

// Con objetivo, lo que el motor de cantidades daría a esa persona si el plato fuera la opción de la comida.
function scaledMains(view: DayView, person: DayPerson, entry: MenuEntry, synthetic: MenuEntry): Map<string, number> | null {
  const menu = person.planMenu.map((item) => (item.meal === entry.meal ? synthetic : item))
  const mains = homePortions(view, withoutShakeSwap(person), entry.meal, menu)?.meals[entry.meal]?.mains
  return mains ? new Map(mains.map((main) => [main.ingredientId, main.grams])) : null
}

// La ración de un plato para una persona en esa comida. Sin objetivo, las cantidades de la receta o el punto medio
// de su rango. null si el plato ya no existe.
export function dishServing(view: DayView, person: DayPerson, entry: MenuEntry, dishId: string): Serving | null {
  const dish = view.catalog.dishes.get(dishId)
  if (!dish) return null
  const synthetic: MenuEntry = {
    ...entry,
    isFree: false,
    option: {
      id: `other:${dish.id}`,
      name: dish.name,
      description: null,
      selected: true,
      own: false,
      itemGroups: [],
      items: [{ id: 'other', dishId, foodId: null, name: dish.name, amount: null, unitName: null, unitGrams: null }],
    },
  }
  // El plato en la versión de quien lo come (foodExclusions.ts).
  const own = personalEntry(synthetic, person.exclusions, view.catalog)
  const scaled = scaledMains(view, person, entry, synthetic)
  const lines: OtherLine[] = []
  for (const ingredient of dishOf(own, view.catalog, dishId)?.ingredients ?? []) {
    if (!isMainRole(ingredient.role)) continue
    // El sustituto de lo que no come no trae cantidades: sin objetivo, va con el punto medio de su ración.
    const substitute = ingredient.replaces ? view.catalog.foods.get(ingredient.foodId) : undefined
    const range = substitute ? portionRange(ingredient, substitute) : null
    const fallback = range
      ? (range.min + range.max) / 2
      : ingredient.amount !== null
        ? gramsOf(ingredient.amount, ingredient.unitGrams)
        : ingredient.minAmount !== null && ingredient.maxAmount !== null
          ? (ingredient.minAmount + ingredient.maxAmount) / 2
          : (ingredient.maxAmount ?? ingredient.minAmount ?? 0)
    lines.push({
      key: `${lines.length}`,
      foodId: ingredient.foodId,
      name: ingredient.foodName,
      grams: round1(scaled?.get(ingredient.id) ?? fallback),
      counts: true,
    })
  }
  const diners = dinersOf(view)
  for (const line of fixedLines(own, view.catalog)) {
    if (line.isStaple || line.grams === null) continue
    lines.push({
      key: `${lines.length}`,
      foodId: line.foodId,
      name: line.foodName,
      grams: round1(line.basis === 'batch' ? line.grams / diners : line.grams),
      counts: line.counts,
    })
  }
  const macros = macrosOfLines(lines, view)
  return { lines, macros }
}

function macrosOfLines(lines: OtherLine[], view: DayView): Macros {
  return lines.reduce((sum, line) => {
    const food = view.catalog.foods.get(line.foodId)
    return line.counts && food && Number.isFinite(line.grams) ? addMacros(sum, macrosOfGrams(asInDish(food), line.grams)) : sum
  }, ZERO_MACROS)
}

export type OtherChoice = { kind: OtherItem['kind']; id: string }

const KINDS: ReadonlyArray<OtherItem['kind']> = ['food', 'leftover', 'dish']

// Los valores de `otherOptions` son «food:id», «leftover:id» o «dish:id».
export function parseOtherChoice(value: string): OtherChoice | null {
  const [kind, ...rest] = value.split(':')
  const id = rest.join(':')
  const match = KINDS.find((item) => item === kind)
  return match && id !== '' ? { kind: match, id } : null
}

const RECOMMENDED_ID = 'recommended'
const MACRO_ROLE = { protein: 'main_protein', carb: 'main_carb' } as const

// Lo que ya cuenta como comido en esa «otra cosa» (alimentos y líneas de platos con cantidad), como líneas con cantidad.
function loggedItems(others: OtherItem[]): DietItem[] {
  const parts = others.flatMap((item) =>
    item.kind === 'food' ? [{ foodId: item.foodId, grams: item.grams }] : item.kind === 'dish' ? item.lines.filter((line) => line.counts) : [],
  )
  return parts
    .filter((part) => Number.isFinite(part.grams) && part.grams > 0)
    .map((part, index) => ({
      id: `logged:${index}`,
      dishId: null,
      foodId: part.foodId,
      name: '',
      amount: part.grams,
      unitName: null,
      unitGrams: null,
    }))
}

// Gramos de `food` que cubren el macro principal (proteína o hidratos) que le tocaba a esa comida a `person`, según el
// reparto del motor para el día (como si el alimento fuera la principal de la comida), descontando lo que `others` ya
// cubre. Respeta los topes de ración del alimento. null: sin objetivo, básico o alimento sin macro principal claro.
export function recommendedGrams(view: DayView, person: DayPerson, entry: MenuEntry, food: Food, others: OtherItem[] = []): number | null {
  const role = food.category === 'protein' || food.category === 'carb' ? MACRO_ROLE[food.category] : null
  if (role === null || food.isStaple) return null
  const dish: Dish = {
    id: RECOMMENDED_ID,
    name: food.name,
    batchFriendly: false,
    fridgeDays: 0,
    steps: [],
    ingredients: [
      {
        id: RECOMMENDED_ID,
        foodId: food.id,
        foodName: food.name,
        role,
        amount: null,
        unitId: null,
        unitName: null,
        unitGrams: null,
        basis: null,
        countsKcal: true,
        share: 100,
        minAmount: null,
        maxAmount: null,
        prep: null,
      },
    ],
  }
  const withDish: DayView = { ...view, catalog: { ...view.catalog, dishes: new Map(view.catalog.dishes).set(dish.id, dish) } }
  const synthetic: MenuEntry = {
    ...entry,
    isFree: false,
    option: {
      id: `other:${RECOMMENDED_ID}`,
      name: food.name,
      description: null,
      selected: true,
      own: false,
      itemGroups: [],
      items: [
        { id: 'other', dishId: dish.id, foodId: null, name: dish.name, amount: null, unitName: null, unitGrams: null },
        ...loggedItems(others),
      ],
    },
  }
  // El alimento y lo ya apuntado los ha elegido la persona a mano: aquí no se cambian aunque los tenga como «no lo como».
  const chosen = new Set([food.id, ...loggedItems(others).map((item) => item.foodId)])
  const chooser = person.exclusions
    ? { ...person, exclusions: { ...person.exclusions, own: new Map([...person.exclusions.own].filter(([id]) => !chosen.has(id))) } }
    : person
  const grams = scaledMains(withDish, chooser, entry, synthetic)?.get(RECOMMENDED_ID)
  if (grams === undefined || !Number.isFinite(grams) || grams <= 0) return null
  // Con unidad de ración (huevo, lata…), en unidades enteras; si no, en gramos enteros.
  const unit = food.units.find((candidate) => candidate.id === food.portionUnitId)
  const rounded = unit && unit.grams > 0 ? Math.max(1, Math.round(grams / unit.grams)) * unit.grams : Math.round(grams)
  return rounded > 0 ? rounded : null
}

export function newOtherItem(
  choice: OtherChoice,
  key: string,
  view: DayView,
  person: DayPerson,
  entry: MenuEntry,
  others: OtherItem[] = [],
): OtherItem | null {
  if (choice.kind === 'food') {
    const food = view.catalog.foods.get(choice.id)
    if (!food) return null
    const recommendedG = recommendedGrams(view, person, entry, food, others)
    if (recommendedG !== null) return { key, kind: 'food', foodId: food.id, grams: recommendedG, recommendedG }
    return { key, kind: 'food', foodId: food.id, grams: defaultAddedGrams(food) ?? displayUnit(food)?.grams ?? DEFAULT_GRAMS }
  }
  if (choice.kind === 'leftover') {
    return view.catalog.dishes.has(choice.id) ? { key, kind: 'leftover', dishId: choice.id, servings: 1 } : null
  }
  const serving = dishServing(view, person, entry, choice.id)
  return serving
    ? { key, kind: 'dish', dishId: choice.id, lines: serving.lines.map((line) => ({ ...line, key: `${key}:${line.key}` })) }
    : null
}

// Lo que se apunta como comido: siempre se sabe (sale de alimentos reales), también sin objetivo.
export function otherIntake(items: OtherItem[], view: DayView, person: DayPerson, entry: MenuEntry): Macros {
  return items.reduce((sum, item) => {
    if (item.kind === 'dish') return addMacros(sum, macrosOfLines(item.lines, view))
    if (item.kind === 'leftover') {
      const serving = dishServing(view, person, entry, item.dishId)
      return serving && Number.isFinite(item.servings) ? addMacros(sum, scaleMacros(serving.macros, item.servings)) : sum
    }
    const food = view.catalog.foods.get(item.foodId)
    return food && Number.isFinite(item.grams) ? addMacros(sum, macrosOfGrams(food, item.grams)) : sum
  }, ZERO_MACROS)
}

// Las salidas llevan dos decimales, como el libro de movimientos: con uno, el culillo dejaría un resto o faltaría.
const round2 = (value: number) => Math.round(value * 100) / 100

// Lo que sale del stock, sumado por alimento y por plato preparado; lo que no pasa de 0 se quita.
export function otherConsumption(itemsByPerson: OtherItem[][]): ConsumptionLine[] {
  const foods = new Map<string, number>()
  const dishes = new Map<string, number>()
  const add = (map: Map<string, number>, id: string, quantity: number) => map.set(id, (map.get(id) ?? 0) + quantity)
  for (const item of itemsByPerson.flat()) {
    if (item.kind === 'food') add(foods, item.foodId, item.grams)
    else if (item.kind === 'leftover') add(dishes, item.dishId, item.servings)
    else for (const line of item.lines) add(foods, line.foodId, line.grams)
  }
  return [
    ...[...foods].map(([foodId, grams]): ConsumptionLine => ({ foodId, quantity: round2(grams) })),
    ...[...dishes].map(([dishId, servings]): ConsumptionLine => ({ dishId, quantity: servings })),
  ].filter((line) => line.quantity > 0)
}

// Junta dos listas de salidas (la del plan y la de «otra cosa») sumando las del mismo alimento o plato y dueño.
export function mergeConsumption(a: ConsumptionLine[], b: ConsumptionLine[]): ConsumptionLine[] {
  const merged = new Map<string, ConsumptionLine>()
  for (const line of [...a, ...b]) {
    const target = 'foodId' in line ? `food:${line.foodId}` : `dish:${line.dishId}`
    const key = `${target}:${line.userId ?? ''}`
    merged.set(key, { ...line, quantity: round2((merged.get(key)?.quantity ?? 0) + line.quantity) })
  }
  return [...merged.values()]
}

// Aplica lo que se está escribiendo (texto) a las cantidades; lo que no se entiende queda en NaN (inválido).
export function applyOtherTexts(items: OtherItem[], texts: Record<string, string>): OtherItem[] {
  const value = (key: string, current: number) => {
    const text = texts[key]
    return text === undefined ? current : (parseDecimal(text) ?? Number.NaN)
  }
  return items.map((item): OtherItem => {
    if (item.kind === 'food') return { ...item, grams: value(item.key, item.grams) }
    if (item.kind === 'leftover') return { ...item, servings: value(item.key, item.servings) }
    return { ...item, lines: item.lines.map((line) => ({ ...line, grams: value(line.key, line.grams) })) }
  })
}

const badGrams = (grams: number) => !Number.isFinite(grams) || grams < 0 || grams > PERSON_MAX_GRAMS
const badServings = (servings: number) =>
  !Number.isFinite(servings) || !Number.isInteger(servings) || servings < 0 || servings > MAX_SERVINGS

// Claves (de la cosa o de la línea del plato) con una cantidad que el servidor no aceptaría.
export function invalidOtherKeys(items: OtherItem[]): Set<string> {
  const keys = new Set<string>()
  for (const item of items) {
    if (item.kind === 'food' && badGrams(item.grams)) keys.add(item.key)
    else if (item.kind === 'leftover' && badServings(item.servings)) keys.add(item.key)
    else if (item.kind === 'dish') for (const line of item.lines) if (badGrams(line.grams)) keys.add(line.key)
  }
  return keys
}

// Hay algo con cantidad: sin eso no se sabe qué comió.
export function hasOtherContent(items: OtherItem[]): boolean {
  return otherConsumption([items]).length > 0
}

const COLLATOR = new Intl.Collator('es')
const byLabel = (a: SearchOption<string>, b: SearchOption<string>) => COLLATOR.compare(a.label, b.label)
const byName = (a: Food, b: Food) => COLLATOR.compare(a.name, b.name)

// El grupo de un alimento en «Otra cosa»: básicos con calorías, lo «hay / no hay» o lo que hay en casa.
export function otherFoodGroup(food: Food): string {
  if (isCalorieStaple(food)) return 'Básicos'
  if (food.stockMode === 'presence') return 'A ojo'
  return 'Alimentos en casa'
}

export type OtherChoices = {
  // Alimentos propios que se ofrecen, en orden de grupo (casa, básicos, a ojo).
  foods: Food[]
  // Sobras y platos, con su prefijo (`leftover:`, `dish:`): van como opciones extra del buscador.
  extraOptions: SearchOption<string>[]
}

// Lo que se puede añadir en «Otra cosa», para el buscador generalizado: alimentos en casa, básicos con calorías
// (no tienen stock que mirar: siempre se ofrecen y nunca salen del stock al confirmar), lo «hay / no hay» (no
// tiene gramos: se ofrece siempre, solo cuenta en los macros), sobras y platos de la biblioteca. `also` son los
// alimentos creados desde el propio buscador: aún no tienen stock, pero ya se pueden apuntar.
export function otherChoices(view: DayView, also: readonly Food[] = []): OtherChoices {
  const prepared = preparedByDish(view.stock)
  const available = availableByFood(view.stock)
  const leftovers = [...view.catalog.dishes.values()]
    .filter((dish) => (prepared.get(dish.id) ?? 0) > 0)
    .map((dish): SearchOption<string> => ({
      value: `leftover:${dish.id}`,
      label: `${dish.name} · ${pluralizeUnit(prepared.get(dish.id) ?? 0, 'ración')}`,
      group: 'Sobras en casa',
    }))
    .sort(byLabel)
  const dishes = [...view.catalog.dishes.values()]
    .map((dish): SearchOption<string> => ({ value: `dish:${dish.id}`, label: dish.name, group: 'Platos cocinados ahora' }))
    .sort(byLabel)
  const all = [...view.catalog.foods.values()]
  const picked = (wanted: (food: Food) => boolean) => all.filter(wanted).sort(byName)
  const foods = [
    ...picked((food) => food.stockMode !== 'presence' && !isCalorieStaple(food) && (available.get(food.id) ?? 0) > 0),
    ...picked(isCalorieStaple),
    ...picked((food) => food.stockMode === 'presence' && !food.isStaple),
  ]
  const offered = new Set(foods.map((food) => food.id))
  for (const food of also) if (!offered.has(food.id)) foods.push(food)
  return { foods, extraOptions: [...leftovers, ...dishes] }
}

// Lo mismo como opciones sueltas con prefijo, para quien no usa el buscador generalizado (cambiar una línea).
export function otherOptions(view: DayView): SearchOption<string>[] {
  const { foods, extraOptions } = otherChoices(view)
  const leftovers = extraOptions.filter((option) => option.value.startsWith('leftover:'))
  const dishes = extraOptions.filter((option) => option.value.startsWith('dish:'))
  const foodOptions = foods.map((food): SearchOption<string> => ({
    value: `food:${food.id}`,
    label: food.name,
    group: otherFoodGroup(food),
  }))
  return [...leftovers, ...foodOptions, ...dishes]
}

// El nombre de la primera cantidad que el servidor no aceptaría, para decir cuál hay que revisar.
export function invalidOtherName(items: OtherItem[], catalog: DayView['catalog']): string | null {
  const invalid = invalidOtherKeys(items)
  for (const item of items) {
    if (item.kind === 'dish') {
      const line = item.lines.find((part) => invalid.has(part.key))
      if (line) return line.name
    } else if (invalid.has(item.key)) {
      const found = item.kind === 'food' ? catalog.foods.get(item.foodId) : catalog.dishes.get(item.dishId)
      return found?.name ?? 'una cosa'
    }
  }
  return null
}
