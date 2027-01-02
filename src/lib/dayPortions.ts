import { MEAL_LABEL, mealWithArticle, type MealType } from '@/lib/dietLabels'
import type { MenuEntry } from '@/lib/dayMenu'
import type { DietItem } from '@/lib/diets'
import { isMainRole, type Dish } from '@/lib/dishes'
import { dishOf, personalEntry, type PersonExclusions } from '@/lib/foodExclusions'
import { proportionPlan, type Follower } from '@/lib/dishProportion'
import { portionRange, solveMains, type MainInput, type SolveResult } from '@/lib/dishSolver'
import type { Food } from '@/lib/foods'
import {
  addMacros,
  asInDish,
  gramsOf,
  macrosOfGrams,
  scaleMacros,
  subtractMacros,
  ZERO_MACROS,
  type Macros,
} from '@/lib/nutrition'
import { DEFAULT_STEP_G, roundPortion } from '@/lib/portionRounding'
import { normalizeSearch } from '@/lib/text'
import type { Profile, ShakeMeal } from '@/lib/profiles'
import type { DailyTarget } from '@/lib/targets'
import { SHAKE_COVERED_G, SHAKE_NEEDED_G, shakeDoses, type ShakeDose } from '@/lib/shakeDose'

// no_main: ninguna comida tiene principal de ese macro; at_max: están en su tope; rounds: se agotaron las rondas de traspaso.
export type ShortfallReason = 'no_main' | 'at_max' | 'rounds' | 'capped'
// Batido añadido a mano (o subido de dosis). Al motor solo le dice que esa comida ya lleva batido: sus gramos no entran
// en el reparto (si entrasen, bajarían las principales y añadirlo no subiría la proteína).
export type ShakeAddition = { meal: MealType; foodId: string; grams: number; replacesMeal?: boolean | null }
export type PersonInput = {
  userId: string
  target: DailyTarget
  profile: Profile
  shakeAddition?: ShakeAddition | null
  // Comidas que esta persona hace fuera ese día: ahí no se crea la comida del batido ni se avisa de que falta.
  awayMeals?: MealType[]
  // Issue 244: lo que no come (foodExclusions.ts).
  exclusions?: PersonExclusions
}
export type MainPortion = {
  ingredientId: string
  foodId: string
  foodName: string
  role: 'main_protein' | 'main_carb'
  grams: number
  units: number | null
  unitName: string | null
  // Solo en los periféricos que escalan con su principal (fase 53 C): si sus macros cuentan en los de la principal.
  countsKcal?: boolean
  // Un alimento suelto de la opción con papel: no va en la olla y su clave es `loose:<alimento>`.
  loose?: boolean
  // Issue 244: nombre del alimento al que sustituye para esa persona.
  replaces?: string
}
export type FixedLine = {
  foodId: string
  foodName: string
  // Plato del que viene la línea (null en un alimento suelto de la opción) y si es un básico: sin cantidad
  // que gastar ni avisar. `alwaysAtHome` = el alimento está marcado como básico de despensa (sal, aceite…)
  // y nunca va a la lista; un básico del plato que no lo está (vino, albahaca) va a la lista sin cantidad.
  dishId: string | null
  isStaple: boolean
  alwaysAtHome: boolean
  amount: number | null
  unitName: string | null
  // Gramos de una unidad casera; null si la cantidad ya va en gramos o la unidad no los tiene definidos
  // (sin ellos no se enseña equivalencia: `grams` valdría lo mismo que `amount`, mejora 129).
  unitGrams: number | null
  grams: number | null
  basis: 'serving' | 'batch' | null
  counts: boolean
  // Un alimento principal «a gusto» (sin cantidad, no básico) cuenta con una ración habitual estimada en los macros
  // del día (bug 75): gramos de esa estimación, o null si no aplica. Es lo que se propone descontar y comprar (issues 290 y 356); en pantalla sigue «a gusto».
  estimatedG: number | null
  // Issue 244: nombre del alimento al que sustituye para esa persona.
  replaces?: string
}
// replacedByShake: el batido ocupa el sitio de la opción del plan (sin principales ni fijos, macros = los del batido).
export type MealPortion = { meal: MealType; mains: MainPortion[]; macros: Macros; replacedByShake?: boolean }
export type ShakePortion = { meal: MealType; foodId: string; grams: number }
export type DayPortions = {
  userId: string
  meals: Partial<Record<MealType, MealPortion>>
  shake: ShakePortion | null
  planned: Macros
  target: Macros
  shortfall: { protein: number; carbs: number }
  // Por qué falta lo que falta, por macro (null si no falta).
  shortfallReason: { protein: ShortfallReason | null; carbs: ShortfallReason | null }
  // Batido que hacía falta y no se ha podido añadir: la comida elegida no existe hoy o es libre.
  shakeSkipped: { meal: MealType; reason: 'missing' | 'free' } | null
  // Mejora 78: la comida del batido del perfil es libre hoy y el comodín ha caído a la otra comida de
  // batido: `from` es la del perfil, `reason` por qué no valía y `shake.meal` donde ha caído.
  shakeFallback?: { from: MealType; reason: 'missing' | 'free' } | null
  // Mejora 103: la comida del batido no la traía la dieta y la ha creado el batido; `shake.meal` es esa comida.
  shakeCreatedMeal?: MealType | null
  // Mejora 81: con un batido añadido a mano, el comodín que pondría el motor si se quitara (null = ninguno). Sin batido
  // añadido no existe. Sirve para nombrar bien la acción de quitar.
  shakeWithoutAddition?: ShakePortion | null
}
export type Catalog = { foods: Map<string, Food>; dishes: Map<string, Dish> }

// Qué parte de los gramos fijos de ese alimento en la comida va en un plato (#473): 1 todo, 0 todo suelto.
export function dishShare(entry: MenuEntry, catalog: Catalog, foodId: string, diners = 1): number {
  let inDish = 0
  let total = 0
  for (const line of fixedLines(entry, catalog)) {
    if (line.foodId !== foodId) continue
    const grams = (line.grams ?? line.estimatedG ?? 0) / (line.basis === 'batch' ? Math.max(1, diners) : 1)
    total += grams
    if (line.dishId !== null) inDish += grams
  }
  return total > 0 ? inDish / total : 0
}

// Por debajo de esto (g) no se avisa de que falta un macro: es ruido de redondeo.
export const SHORTFALL_SHOW_G = 5
// Veces que se pasa a otras comidas lo que una no puede absorber.
export const REDISTRIBUTION_ROUNDS = 2
// Lo que no llega a esta cantidad (g) no merece pasarse a otra comida.
export const PASS_ON_MIN_G = 1
export const MAX_RECEIVED_SHARE = 0.25
// Peso de cada comida al repartir el objetivo; almuerzo y cena salen del perfil (estos son sus valores por defecto).
export const MEAL_WEIGHT: Record<MealType, number> = { breakfast: 20, mid_morning: 10, lunch: 55, snack: 10, dinner: 45 }
const PERCENT_TOTAL = 100
const MACROS_SOLVED = ['protein', 'carbs'] as const

type Pair = { protein: number; carbs: number }
// `followers`: en un plato de proporción fija, los periféricos que se escalan con esta principal; su `food` ya trae
// los macros de la ración entera (fase 53 C).
type MainSpec = Omit<MainInput, 'food'> & { food: Food; ingredientId: string; followers?: Follower[]; referenceG?: number; dishId: string; loose?: boolean; replaces?: string }
type Composed = { meal: MealType; mains: MainSpec[]; fixed: Macros; free: boolean; replaced?: boolean; created?: boolean }
type ShakePlan = ShakePortion & { macros: Macros }
type Capped = { protein: boolean; carbs: boolean }
type Plan = { solved: Map<MealType, SolveResult>; shortfall: Pair; capped: Capped }

export const targetMacros = (target: DailyTarget): Macros => ({
  kcal: target.kcal,
  protein: target.proteinG,
  carbs: target.carbsG,
  fat: target.fatG,
})

export const mealWeight = (meal: MealType, lunchSharePct: number): number => {
  if (meal === 'lunch') return lunchSharePct
  return meal === 'dinner' ? PERCENT_TOTAL - lunchSharePct : MEAL_WEIGHT[meal]
}

// La unidad entera de ración del alimento (huevo, lata…), si tiene.
function portionUnit(food: Food): { grams: number; name: string } | null {
  return food.units.find((unit) => unit.id === food.portionUnitId) ?? null
}

// Lo que no se escala en la comida: alimentos (sin papel) con cantidad de la opción y periféricos o básicos de sus platos.
// Igual para todos los comensales; los alimentos o platos borrados del catálogo se ignoran.
export function fixedLines(entry: MenuEntry, catalog: Catalog): FixedLine[] {
  return entryLines(entry, catalog, true)
}

// Solo lo que llevan los platos (lo que va en la olla), sin los alimentos sueltos de la opción.
export function dishFixedLines(entry: MenuEntry, catalog: Catalog): FixedLine[] {
  return entryLines(entry, catalog, false)
}

function entryLines(entry: MenuEntry, catalog: Catalog, includeLoose: boolean): FixedLine[] {
  return (entry.option?.items ?? []).flatMap((item): FixedLine[] => {
    if (item.dishId !== null) {
      const dish = dishOf(entry, catalog, item.dishId)
      return dish ? dishLines(dish, catalog) : []
    }
    // Con papel es una principal (mainsOf), no una línea fija.
    if (!includeLoose || item.mainRole) return []
    const food = item.foodId === null ? undefined : catalog.foods.get(item.foodId)
    if (!food) return []
    return [
      {
        foodId: food.id,
        foodName: food.name,
        dishId: null,
        isStaple: food.isStaple,
        alwaysAtHome: food.isStaple,
        amount: item.amount,
        unitName: item.unitName,
        unitGrams: item.unitGrams,
        grams: item.amount === null ? null : gramsOf(item.amount, item.unitGrams),
        basis: 'serving',
        counts: item.amount !== null,
        estimatedG: item.amount === null && !food.isStaple ? estimatedServingG(food) : null,
        ...(item.replaces ? { replaces: item.replaces } : {}),
      },
    ]
  })
}

function dishLines(dish: Dish, catalog: Catalog): FixedLine[] {
  // Los seguidores de un plato de proporción fija salen como principales (con su líder), no como líneas fijas.
  const followerIds = new Set(proportionPlan(dish, catalog.foods)?.followers.map((follower) => follower.ingredient.id))
  return dish.ingredients
    .filter((ingredient) => !isMainRole(ingredient.role) && !followerIds.has(ingredient.id))
    .flatMap((ingredient): FixedLine[] => {
      const food = catalog.foods.get(ingredient.foodId)
      if (!food) return []
      return [
        {
          foodId: food.id,
          foodName: food.name,
          dishId: dish.id,
          isStaple: ingredient.role === 'staple' || food.isStaple,
          alwaysAtHome: food.isStaple,
          amount: ingredient.amount,
          unitName: ingredient.unitName,
          unitGrams: ingredient.unitGrams,
          grams: ingredient.amount === null ? null : gramsOf(ingredient.amount, ingredient.unitGrams),
          basis: ingredient.basis,
          counts: ingredient.countsKcal && ingredient.amount !== null,
          estimatedG: null,
          ...(ingredient.replaces ? { replaces: ingredient.replaces } : {}),
        },
      ]
    })
}

// Cada plato suma 100 en su papel; con varios platos con el mismo papel, el % de cada principal se reparte entre ellos
// según lo que aporta cada plato (g del macro de ese papel en el punto medio del rango de sus principales), no a partes
// iguales: así un huevo que solo acompaña un plato pesa menos que un pescado. Los rangos siguen siendo el tope.
function mainsOf(entry: MenuEntry, catalog: Catalog): MainSpec[] {
  const looseSeen = new Map<string, number>()
  const specs = (entry.option?.items ?? []).flatMap((item): MainSpec[] => {
    if (item.dishId !== null) {
      const dish = dishOf(entry, catalog, item.dishId)
      return dish ? dishMains(dish, catalog) : []
    }
    return looseMains(item, catalog, looseSeen)
  })
  return weighDishes(specs)
}

// Un alimento suelto con papel es la única principal de su propio «plato». La clave sale del alimento, no de la fila:
// al editar la opción las filas cambian de id y lo corregido al confirmar se perdería.
function looseMains(item: DietItem, catalog: Catalog, seen: Map<string, number>): MainSpec[] {
  const food = item.foodId === null || !item.mainRole ? undefined : catalog.foods.get(item.foodId)
  if (!food || !item.mainRole) return []
  const times = (seen.get(food.id) ?? 0) + 1
  seen.set(food.id, times)
  const key = times === 1 ? `loose:${food.id}` : `loose:${food.id}:${times}`
  return [
    {
      key,
      ingredientId: key,
      dishId: key,
      role: item.mainRole,
      food,
      share: 100,
      loose: true,
      ...(item.replaces ? { replaces: item.replaces } : {}),
      ...portionRange({ role: item.mainRole, minAmount: null, maxAmount: null }, food),
    },
  ]
}

function dishMains(dish: Dish, catalog: Catalog): MainSpec[] {
  const proportion = proportionPlan(dish, catalog.foods)
  return dish.ingredients.flatMap((ingredient): MainSpec[] => {
    if (proportion && isMainRole(ingredient.role) && proportion.leader.id === ingredient.id) {
      const role = ingredient.role === 'main_carb' ? 'main_carb' : 'main_protein'
      return [
        {
          key: ingredient.id,
          ingredientId: ingredient.id,
          dishId: dish.id,
          role,
          food: proportion.food,
          share: ingredient.share,
          min: proportion.min,
          max: proportion.max,
          followers: proportion.followers,
          referenceG: proportion.referenceG,
          ...(ingredient.replaces ? { replaces: ingredient.replaces } : {}),
        },
      ]
    }
    const food = catalog.foods.get(ingredient.foodId)
    if (!food || !isMainRole(ingredient.role)) return []
    const role = ingredient.role === 'main_carb' ? 'main_carb' : 'main_protein'
    return [
      {
        key: ingredient.id,
        ingredientId: ingredient.id,
        dishId: dish.id,
        role,
        food: asInDish(food),
        share: ingredient.share,
        ...portionRange(ingredient, food),
        ...(ingredient.replaces ? { replaces: ingredient.replaces } : {}),
      },
    ]
  })
}

const roleGramsPerG = (spec: MainSpec): number =>
  (spec.role === 'main_protein' ? spec.food.protein : spec.food.carbs) / 100

// Aporte de un plato al papel: Σ (% de la principal × macro por g × punto medio de su rango).
const dishContribution = (specs: MainSpec[]): number =>
  specs.reduce((sum, spec) => sum + (spec.share / 100) * roleGramsPerG(spec) * ((spec.min + spec.max) / 2), 0)

function weighDishes(specs: MainSpec[]): MainSpec[] {
  const dishIdsOf = (role: MainSpec['role']) => [...new Set(specs.filter((spec) => spec.role === role).map((spec) => spec.dishId))]
  const factor = new Map<string, number>()
  for (const role of ['main_protein', 'main_carb'] as const) {
    const ids = dishIdsOf(role)
    const contributions = ids.map((id) => dishContribution(specs.filter((spec) => spec.role === role && spec.dishId === id)))
    const total = contributions.reduce((sum, value) => sum + value, 0)
    ids.forEach((id, i) => factor.set(`${role}:${id}`, total > 0 ? contributions[i] / total : 1 / ids.length))
  }
  return specs.map((spec) => ({ ...spec, share: spec.share * (factor.get(`${spec.role}:${spec.dishId}`) ?? 1) }))
}

// Raciones habituales (g) de lo que la dieta deja «a gusto», por palabra del nombre del alimento. Son estimaciones, nunca
// una cantidad de la nutricionista. Sin coincidencia: 100 g de proteína o 40 g de hidratos; otras categorías, nada.
// Fuentes (bug 75 histórico): SENC 2004 «Raciones recomendadas» (queso fresco 80-125 g, cereales de desayuno 30-40 g,
// pan 40-60 g, pescado 125-150 g, carnes magras 100-125 g), tablas de pesos de medidas caseras de la UCM (yogur 125 g,
// loncha de jamón 30-40 g, de pavo 25 g, lata de atún 56-82 g, rebanada grande de pan 40 g, salmón ahumado 20 g/loncha) y
// envases de Open Food Facts (skyr 150 g = 1 ración, cottage Hacendado 200 g = 1 ración). El orden importa: gana el primero.
const USUAL_SERVING_G: Array<[RegExp, number]> = [
  [/skyr/i, 150],
  [/cottage/i, 200],
  [/queso (fresco )?batido|requeson/i, 125],
  [/yogur/i, 125],
  [/salmon ahumado/i, 40],
  [/salmon/i, 125],
  [/atun/i, 80],
  [/pollo/i, 100],
  [/pavo|jamon/i, 60],
  [/corn ?flakes|cereal/i, 35],
  [/avena|copos/i, 40],
  [/\bpan\b|tostada/i, 40],
]
const USUAL_FALLBACK_G = { protein: 100, carb: 40 } as const

export function estimatedServingG(food: Food): number | null {
  const name = normalizeSearch(food.name)
  const known = USUAL_SERVING_G.find(([pattern]) => pattern.test(name))
  if (known) return known[1]
  return food.category === 'protein' || food.category === 'carb' ? USUAL_FALLBACK_G[food.category] : null
}

const fixedMacros = (lines: FixedLine[], catalog: Catalog, diners: number): Macros =>
  lines.reduce((sum, line) => {
    if (!line.counts && line.estimatedG !== null && line.grams === null) {
      const food = catalog.foods.get(line.foodId) as Food
      return addMacros(sum, macrosOfGrams(line.dishId === null ? food : asInDish(food), line.estimatedG))
    }
    if (!line.counts || line.grams === null) return sum
    // Lo de la tanda se reparte entre los comensales; fixedLines solo incluye alimentos del catálogo.
    const food = catalog.foods.get(line.foodId) as Food
    const grams = line.grams / (line.basis === 'batch' ? Math.max(1, diners) : 1)
    return addMacros(sum, macrosOfGrams(line.dishId === null ? food : asInDish(food), grams))
  }, ZERO_MACROS)

// Entre cuántos se reparte lo de la tanda: el mismo número todo el día o uno por comida (quienes comen esa opción).
export type Diners = number | ((meal: MealType) => number)

function composeMeals(menu: MenuEntry[], catalog: Catalog, diners: Diners): Composed[] {
  return menu
    .filter((entry) => entry.isFree || entry.option !== null)
    .map((entry) => ({
      meal: entry.meal,
      mains: mainsOf(entry, catalog),
      fixed: entry.isFree
        ? ZERO_MACROS
        : fixedMacros(fixedLines(entry, catalog), catalog, typeof diners === 'number' ? diners : diners(entry.meal)),
      free: entry.isFree,
    }))
}

const isScalable = (meal: Composed) => meal.mains.length > 0

// La comida del batido sin su opción: ni principales ni fijos, así que no pesa en el reparto y sus kcal pasan al resto.
const replacedBy = (composed: Composed[], meal: MealType): Composed[] =>
  composed.map((item) => (item.meal === meal ? { ...item, mains: [], fixed: ZERO_MACROS, replaced: true } : item))

// Objetivo de proteína e hidratos de cada comida escalable: su parte del resto del día
// (sin lo fijo de las demás ni el batido) menos lo fijo de la propia comida.
function baseTargets(composed: Composed[], dayTarget: Macros, shake: Macros, lunchSharePct: number): Map<MealType, Pair> {
  const fixedTotal = composed
    .filter((meal) => !isScalable(meal) && !meal.free)
    .reduce((sum, meal) => addMacros(sum, meal.fixed), shake)
  const rest = subtractMacros(dayTarget, fixedTotal)
  const eaters = composed.filter((meal) => isScalable(meal) || meal.free)
  const totalWeight = eaters.reduce((sum, meal) => sum + mealWeight(meal.meal, lunchSharePct), 0)

  return new Map(
    composed.filter(isScalable).map((meal) => {
      const part = scaleMacros(rest, mealWeight(meal.meal, lunchSharePct) / totalWeight)
      return [meal.meal, { protein: part.protein - meal.fixed.protein, carbs: part.carbs - meal.fixed.carbs }]
    }),
  )
}

const withExtra = (base: Pair, extra: Pair): Pair => ({
  protein: Math.max(0, base.protein + extra.protein),
  carbs: Math.max(0, base.carbs + extra.carbs),
})

type Move = { meal: Composed; amount: number }

// Quita `amount` del objetivo de cada comida de origen y lo reparte (por peso) entre las receptoras.
// Un importe negativo es un exceso: las receptoras reciben menos objetivo.
function spread(
  base: Map<MealType, Pair>,
  extra: Map<MealType, Pair>,
  moves: Move[],
  receivers: Composed[],
  macro: (typeof MACROS_SOLVED)[number],
  lunchSharePct: number,
  received: Map<MealType, Pair>,
  capped: Capped,
): Map<MealType, Pair> {
  const missing = moves.reduce((sum, move) => sum + move.amount, 0)
  const receiverWeight = receivers.reduce((sum, meal) => sum + mealWeight(meal.meal, lunchSharePct), 0)
  const next = new Map(extra)
  let accepted = 0
  for (const meal of receivers) {
    const current = next.get(meal.meal) as Pair
    const share = (missing * mealWeight(meal.meal, lunchSharePct)) / receiverWeight
    let taken = share
    if (share > 0) {
      const alreadyReceived = (received.get(meal.meal) as Pair)[macro]
      const room = Math.max(0, MAX_RECEIVED_SHARE * Math.max(0, (base.get(meal.meal) as Pair)[macro]) - alreadyReceived)
      taken = Math.min(share, room)
      if (share - taken > PASS_ON_MIN_G) capped[macro] = true
      received.set(meal.meal, { ...(received.get(meal.meal) as Pair), [macro]: alreadyReceived + taken })
    }
    accepted += taken
    next.set(meal.meal, { ...current, [macro]: current[macro] + taken })
  }
  // Las de origen solo sueltan lo que se acepta: lo recortado se queda sin cubrir y cuenta como déficit.
  const released = missing > 0 ? accepted / missing : 1
  for (const move of moves) {
    const current = next.get(move.meal.meal) as Pair
    next.set(move.meal.meal, { ...current, [macro]: current[macro] - move.amount * released })
  }
  return next
}

// Si lo fijo de una comida supera su parte, el exceso se resta a las demás comidas escalables.
function absorbFixedExcess(
  scalable: Composed[],
  base: Map<MealType, Pair>,
  macro: (typeof MACROS_SOLVED)[number],
  extra: Map<MealType, Pair>,
  lunchSharePct: number,
  received: Map<MealType, Pair>,
  capped: Capped,
): Map<MealType, Pair> {
  const over = scalable.filter((meal) => (base.get(meal.meal) as Pair)[macro] < 0)
  const receivers = scalable.filter((meal) => !over.includes(meal))
  if (over.length === 0 || receivers.length === 0) return extra
  const moves = over.map((meal) => ({ meal, amount: (base.get(meal.meal) as Pair)[macro] }))
  return spread(base, extra, moves, receivers, macro, lunchSharePct, received, capped)
}

// Pasa a las comidas que aún admiten más lo que las saturadas no pueden absorber de un macro.
function passOn(
  scalable: Composed[],
  solved: Map<MealType, SolveResult>,
  extra: Map<MealType, Pair>,
  macro: (typeof MACROS_SOLVED)[number],
  lunchSharePct: number,
  base: Map<MealType, Pair>,
  received: Map<MealType, Pair>,
  capped: Capped,
): Map<MealType, Pair> {
  const result = (meal: Composed) => solved.get(meal.meal) as SolveResult
  const spilling = scalable.filter((meal) => result(meal).saturated[macro] && result(meal).unmet[macro] > PASS_ON_MIN_G)
  const receivers = scalable.filter((meal) => !result(meal).saturated[macro])
  if (spilling.length === 0 || receivers.length === 0) return extra

  const moves = spilling.map((meal) => ({ meal, amount: result(meal).unmet[macro] }))
  return spread(base, extra, moves, receivers, macro, lunchSharePct, received, capped)
}

function planDay(composed: Composed[], dayTarget: Macros, shake: Macros, lunchSharePct: number): Plan {
  const scalable = composed.filter(isScalable)
  const base = baseTargets(composed, dayTarget, shake, lunchSharePct)
  const solveAll = (extra: Map<MealType, Pair>) =>
    new Map(
      scalable.map((meal) => [
        meal.meal,
        solveMains(meal.mains, withExtra(base.get(meal.meal) as Pair, extra.get(meal.meal) as Pair)),
      ]),
    )

  const noExtra = new Map<MealType, Pair>(scalable.map((meal) => [meal.meal, { protein: 0, carbs: 0 }]))
  const received = new Map<MealType, Pair>(scalable.map((meal) => [meal.meal, { protein: 0, carbs: 0 }]))
  const capped: Capped = { protein: false, carbs: false }
  let extra = MACROS_SOLVED.reduce((current, macro) => absorbFixedExcess(scalable, base, macro, current, lunchSharePct, received, capped), noExtra)
  let solved = solveAll(extra)
  for (let round = 0; round < REDISTRIBUTION_ROUNDS; round += 1) {
    const next = MACROS_SOLVED.reduce((current, macro) => passOn(scalable, solved, current, macro, lunchSharePct, base, received, capped), extra)
    if (next === extra) break
    extra = next
    solved = solveAll(extra)
  }

  const missing = (macro: (typeof MACROS_SOLVED)[number]) =>
    [...solved.values()].reduce((sum, result) => sum + result.unmet[macro], 0)
  return { solved, shortfall: { protein: missing('protein'), carbs: missing('carbs') }, capped }
}

type ShakeCandidate = { doses: ShakeDose[]; meal: MealType; food: Food | undefined; skipped: DayPortions['shakeSkipped'] }

// Las dos comidas donde va el batido (el resto solo lo recibe como remedio a la proteína baja).
export const isShakeMeal = (meal: MealType): meal is ShakeMeal => meal === 'mid_morning' || meal === 'snack'

// La comida del batido de un día: la del batido añadido (o movido, fase 46) si lo hay; si no, la del perfil.
export const shakeMealOf = (profile: Pick<Profile, 'shakeMeal'>, shakeAddition: Pick<ShakeAddition, 'meal'> | null | undefined): MealType =>
  shakeAddition?.meal ?? profile.shakeMeal

// ¿El batido de esa comida la sustituye (issue 364)? Lo elegido en el batido añadido ahí y, si no hay elección, lo del
// perfil; siempre solo a media mañana o en la merienda. Es la única que lo decide.
export const shakeReplaces = (
  profile: Pick<Profile, 'shakeReplacesMeal'>,
  meal: MealType,
  added?: Pick<ShakeAddition, 'meal' | 'replacesMeal'> | null,
): boolean => isShakeMeal(meal) && ((added?.meal === meal ? added.replacesMeal : null) ?? profile.shakeReplacesMeal)

// El batido solo vale si está activado, hay proteína elegida y la comida existe y no es libre.
function shakeFor(profile: Profile, shakeMeal: MealType, composed: Composed[], catalog: Catalog): ShakeCandidate {
  const food = profile.shakeFoodId === null ? undefined : catalog.foods.get(profile.shakeFoodId)
  const meal = composed.find((candidate) => candidate.meal === shakeMeal)
  if (!profile.shakeEnabled || !food) return { doses: [], meal: shakeMeal, food, skipped: null }
  if (!meal || meal.free) return { doses: [], meal: shakeMeal, food, skipped: { meal: shakeMeal, reason: meal ? 'free' : 'missing' } }
  return { doses: shakeDoses(profile, food), meal: shakeMeal, food, skipped: null }
}

// La otra comida de batido (merienda si el perfil dice media mañana, y al revés).
const otherShakeMeal = (meal: MealType): ShakeMeal | null => (meal === 'mid_morning' ? 'snack' : meal === 'snack' ? 'mid_morning' : null)

// Mejora 78: si la comida del batido del perfil es libre ese día y no hay un batido añadido a mano, el
// comodín cae a la otra comida de batido, si esa existe y no es libre. Si la del perfil no existe, no cae:
// la crea el propio batido (mejora 103).
function fallbackShakeMeal(profile: Profile, composed: Composed[]): { meal: ShakeMeal; reason: 'missing' | 'free' } | null {
  const own = composed.find((candidate) => candidate.meal === profile.shakeMeal)
  if (!own || !own.free) return null
  const other = otherShakeMeal(profile.shakeMeal)
  const candidate = other && composed.find((meal) => meal.meal === other)
  return other && candidate && !candidate.free ? { meal: other, reason: 'free' } : null
}

// La comida del batido, si se ha añadido uno a mano en ella (y existe y no es libre).
function mealWithAddedShake({ shakeAddition: added }: PersonInput, shakeMeal: MealType, composed: Composed[], catalog: Catalog): MealType | null {
  const meal = composed.find((candidate) => candidate.meal === shakeMeal)
  if (!added || !catalog.foods.has(added.foodId) || added.meal !== shakeMeal || !meal || meal.free) return null
  return added.meal
}

// Lo que se pierde al redondear las principales (conseguido − redondeado), por macro.
function roundingLoss(meal: Composed, plan: Plan, portion: MealPortion): Pair {
  const achieved = (plan.solved.get(meal.meal) as SolveResult).achieved
  const rounded = meal.mains.reduce(
    (sum, main, index) => addMacros(sum, macrosOfGrams(main.food, portion.mains[index].grams)),
    ZERO_MACROS,
  )
  return { protein: achieved.protein - rounded.protein, carbs: achieved.carbs - rounded.carbs }
}

function reasonFor(plan: Plan, macro: (typeof MACROS_SOLVED)[number], shortfall: number): ShortfallReason | null {
  if (shortfall <= 0) return null
  const withRole = [...plan.solved.values()].filter((result) => !result.absent[macro])
  if (withRole.length === 0) return 'no_main'
  if (plan.capped[macro]) return 'capped'
  return withRole.every((result) => result.saturated[macro]) ? 'at_max' : 'rounds'
}

// Gramos del líder en la receta: el peso del líder con el que cuadran las cantidades de sus seguidores.
const referenceOf = (main: MainSpec): number => main.referenceG ?? 1

function roundMeal(meal: Composed, plan: Plan, shake: ShakePlan | null): MealPortion {
  const rawGrams = (key: string) => (plan.solved.get(meal.meal) as SolveResult).grams[key]
  const mains = meal.mains.map((main): MainPortion => {
    const unit = portionUnit(main.food)
    const rounded = roundPortion(rawGrams(main.key), {
      stepG: main.food.portionStepG ?? DEFAULT_STEP_G[main.food.category],
      unitGrams: unit?.grams ?? null,
      min: main.min,
      max: main.max,
    })
    return {
      ingredientId: main.ingredientId,
      foodId: main.food.id,
      foodName: main.food.name,
      role: main.role,
      grams: rounded.grams,
      units: rounded.units,
      unitName: unit?.name ?? null,
      ...(main.loose ? { loose: true } : {}),
      ...(main.replaces ? { replaces: main.replaces } : {}),
    }
  })
  // Los periféricos de un plato de proporción fija salen detrás de las principales, a la escala de la ración redondeada
  // de su líder (sus macros ya cuentan en los de la principal).
  const followers = meal.mains.flatMap((main, index): MainPortion[] =>
    (main.followers ?? []).map((follower) => ({
      ingredientId: follower.ingredient.id,
      foodId: follower.food.id,
      foodName: follower.food.name,
      role: main.role,
      grams: Math.round((follower.referenceG * mains[index].grams) / referenceOf(main)),
      units: null,
      unitName: null,
      countsKcal: follower.ingredient.countsKcal,
      ...(follower.ingredient.replaces ? { replaces: follower.ingredient.replaces } : {}),
    })),
  )
  const fromMains = meal.mains.reduce(
    (sum, main, index) => addMacros(sum, macrosOfGrams(main.food, mains[index].grams)),
    meal.fixed,
  )
  const macros = shake?.meal === meal.meal ? addMacros(fromMains, shake.macros) : fromMains
  const all = [...mains, ...followers]
  return meal.replaced ? { meal: meal.meal, mains: all, macros, replacedByShake: true } : { meal: meal.meal, mains: all, macros }
}

// Lo que falta tras redondear: el hueco del solver más lo que se pierde al redondear las raciones.
function finalShortfall(composed: Composed[], plan: Plan, portions: MealPortion[]): Pair {
  const losses = composed.flatMap((meal, index) => (isScalable(meal) ? [roundingLoss(meal, plan, portions[index])] : []))
  const missing = (macro: (typeof MACROS_SOLVED)[number]) =>
    Math.round(Math.max(0, plan.shortfall[macro] + losses.reduce((sum, loss) => sum + loss[macro], 0)))
  return { protein: missing('protein'), carbs: missing('carbs') }
}

// El día de una persona: reparte su objetivo entre las comidas, resuelve los gramos de lo principal,
// añade el batido si falta proteína y redondea a raciones prácticas. `forceShake`: calcula la dosis aunque el día sin
// sustituir no la pida (la del batido que se mueve a otra comida, que al sustituirla deja de cubrir lo suyo).
export function computeDayPortions(
  menu: MenuEntry[],
  person: PersonInput,
  catalog: Catalog,
  diners: Diners,
  { forceShake = false }: { forceShake?: boolean } = {},
): DayPortions {
  const own = person.exclusions ? menu.map((entry) => personalEntry(entry, person.exclusions, catalog)) : menu
  const composed = composeMeals(own, catalog, diners)
  const dayTarget = targetMacros(person.target)
  const lunchShare = person.profile.lunchSharePct

  const plain = planDay(composed, dayTarget, ZERO_MACROS, lunchShare)
  const needsShake = forceShake || Math.round(Math.max(0, plain.shortfall.protein)) >= SHAKE_NEEDED_G
  // Un batido añadido a mano solo reubica el comodín (fase 46) si el del perfil tendría dónde ir ese día. Si la comida
  // del perfil no existe o es libre, lo añadido va encima y no entra en el reparto: si no, el motor pondría un
  // comodín en la comida añadida y recortaría las principales (bug 77).
  const profileMeal = composed.find((candidate) => candidate.meal === person.profile.shakeMeal)
  const awayFromShake = person.awayMeals?.includes(person.profile.shakeMeal) ?? false
  // Mejora 103: si el batido hace falta y la dieta no trae su comida, el batido la crea como comida propia en vez de
  // perderse o caer a la otra. No se crea si la persona hace esa comida fuera, si hay un batido añadido a mano (ese
  // manda, bug 77) o si el día no tiene ninguna comida de la dieta donde apoyarse.
  const shakeFood = person.profile.shakeFoodId === null ? undefined : catalog.foods.get(person.profile.shakeFoodId)
  const createsMeal =
    needsShake &&
    !person.shakeAddition &&
    person.profile.shakeEnabled &&
    shakeFood !== undefined &&
    shakeFood.protein > 0 &&
    profileMeal === undefined &&
    !awayFromShake &&
    composed.some((meal) => !meal.free)
      ? person.profile.shakeMeal
      : null
  const dayComposed: Composed[] = createsMeal
    ? [...composed, { meal: createsMeal, mains: [], fixed: ZERO_MACROS, free: false, created: true }]
    : composed
  const fallback = person.shakeAddition ? null : fallbackShakeMeal(person.profile, dayComposed)
  const shakeMeal = profileMeal && !profileMeal.free ? shakeMealOf(person.profile, person.shakeAddition) : (fallback?.meal ?? person.profile.shakeMeal)
  const { doses, food, skipped } = shakeFor(person.profile, shakeMeal, dayComposed, catalog)
  // Un almuerzo o una cena no se sustituyen nunca: ahí el batido solo llega como remedio a la proteína baja.
  const replaces = person.profile.shakeEnabled && shakeReplaces(person.profile, shakeMeal, person.shakeAddition)
  // La sustitución de la comida de un batido añadido a mano sí vale aunque no mueva el comodín.
  const addedMeal = person.shakeAddition?.meal
  const replacesAdded = person.profile.shakeEnabled && addedMeal !== undefined && shakeReplaces(person.profile, addedMeal, person.shakeAddition)
  const addedAt = replacesAdded ? mealWithAddedShake(person, addedMeal, composed, catalog) : null
  const evaluate = (shake: ShakePlan | null) => {
    // Cada candidato se evalúa ya con la comida sustituida: al quitarla cambia la proteína que falta. La comida
    // creada por el batido es solo el batido, así que cuenta como sustituida aunque el ajuste no esté activado.
    const replaced = shake && (replaces || shake.meal === createsMeal) ? shake.meal : addedAt
    const day = replaced ? replacedBy(dayComposed, replaced) : dayComposed
    const nonFree = day.filter((meal) => !meal.free)
    const plan = shake || replaced ? planDay(day, dayTarget, shake?.macros ?? ZERO_MACROS, lunchShare) : plain
    const portions = nonFree.map((meal) => roundMeal(meal, plan, shake))
    return { shake, plan, portions, shortfall: finalShortfall(nonFree, plan, portions) }
  }
  let chosen = evaluate(null)
  if (needsShake && food) {
    for (const dose of doses) {
      chosen = evaluate({ meal: shakeMeal, foodId: dose.foodId, grams: dose.grams, macros: macrosOfGrams(food, dose.grams) })
      if (chosen.shortfall.protein < SHAKE_COVERED_G) break
    }
  }
  const { shake, plan, portions, shortfall } = chosen
  const withoutAddition = person.shakeAddition
    ? { shakeWithoutAddition: computeDayPortions(menu, { ...person, shakeAddition: null }, catalog, diners, { forceShake }).shake }
    : {}
  return {
    userId: person.userId,
    meals: Object.fromEntries(portions.map((portion) => [portion.meal, portion])),
    shake: shake && { meal: shake.meal, foodId: shake.foodId, grams: shake.grams },
    planned: portions.reduce((sum, portion) => addMacros(sum, portion.macros), ZERO_MACROS),
    target: dayTarget,
    shortfall,
    shortfallReason: { protein: reasonFor(plan, 'protein', shortfall.protein), carbs: reasonFor(plan, 'carbs', shortfall.carbs) },
    // Fuera en la comida del batido no se pide ni se avisa de que no cupo.
    shakeSkipped: needsShake && !awayFromShake ? skipped : null,
    shakeFallback: needsShake && fallback && shake ? { from: person.profile.shakeMeal, reason: fallback.reason } : null,
    shakeCreatedMeal: shake && shake.meal === createsMeal ? createsMeal : null,
    ...withoutAddition,
  }
}

// Mejora 78: dónde ha caído el comodín y por qué («Batido en la merienda: hoy no hay media mañana»).
export function shakeFallbackText(fallback: NonNullable<DayPortions['shakeFallback']>, to: MealType): string {
  const why = fallback.reason === 'free' ? `${mealWithArticle(fallback.from)} es libre` : `no hay ${MEAL_LABEL[fallback.from].toLowerCase()}`
  return `Batido en ${mealWithArticle(to)}: hoy ${why}`
}
