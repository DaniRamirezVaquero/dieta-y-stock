import type { DishIngredient } from '@/lib/dishes'
import type { Food } from '@/lib/foods'
import { MAIN_KINDS } from '@/lib/mainKinds'
import { addMacros, macrosOfGrams, ZERO_MACROS, type Macros } from '@/lib/nutrition'

export type MainRole = 'main_protein' | 'main_carb'

export type MainInput = {
  key: string
  role: MainRole
  food: Pick<Food, 'kcal' | 'protein' | 'carbs' | 'fat'>
  // % del macro del papel que aporta esta principal (0–100).
  share: number
  min: number
  max: number
}
export type SolveResult = {
  grams: Record<string, number>
  achieved: Macros
  // objetivo − conseguido: positivo = falta, negativo = sobra por el mínimo.
  unmet: { protein: number; carbs: number }
  // Todas las principales de ese papel en su máximo (o no hay ninguna): no admiten más.
  saturated: { protein: boolean; carbs: boolean }
  // La comida no tiene ninguna principal de ese papel.
  absent: { protein: boolean; carbs: boolean }
}

// Rango por ración según el papel, cuando ni el plato ni el alimento fijan uno (gramos del catálogo).
export const CATEGORY_RANGE = {
  main_protein: { min: 60, max: 250 },
  main_carb: { min: 30, max: 150 },
} as const
// Vueltas como mucho entre proteína e hidratos, y cambio (g) por debajo del cual ya no se mueven.
const MAX_SWEEPS = 200
const CONVERGED_G = 1e-9
const GRAMS_PER_100G = 100
const MIN_SHARE_PCT = 0.01
const SATURATION_EPS = 1e-6

type Prepared = MainInput & { protein: number; carbs: number }
type Target = { protein: number; carbs: number }

// min = rango del plato o de su categoría; max = rango del plato, máximo del alimento o de su categoría.
export function portionRange(
  ingredient: Pick<DishIngredient, 'role' | 'minAmount' | 'maxAmount'>,
  food: Pick<Food, 'maxServingG' | 'mainKind'>,
): { min: number; max: number } {
  const category = CATEGORY_RANGE[ingredient.role === 'main_carb' ? 'main_carb' : 'main_protein']
  const kind = food.mainKind ? MAIN_KINDS[food.mainKind] : null
  const foodMax = food.maxServingG ?? kind?.max ?? null
  const maxCandidate = Math.min(ingredient.maxAmount ?? Infinity, foodMax ?? Infinity)
  const max = Number.isFinite(maxCandidate) ? maxCandidate : category.max
  const minCandidate = Math.min(ingredient.minAmount ?? Infinity, kind?.min ?? Infinity)
  const min = Math.min(Number.isFinite(minCandidate) ? minCandidate : category.min, max)
  return { min, max }
}

const roleMacro = (main: Prepared): number => (main.role === 'main_protein' ? main.protein : main.carbs)
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

// Cada principal con su peso dentro del papel (los pesos de un papel suman 1).
function weights(list: Prepared[]): number[] {
  const raw = list.map((main) => Math.max(main.share, MIN_SHARE_PCT))
  const total = raw.reduce((sum, value) => sum + value, 0)
  return raw.map((value) => value / total)
}

// Gramos de las principales de un papel para aportar `amount` g de su macro, según el peso de cada una.
// Se fija en su borde el lado que más se sale del rango y las demás cubren lo que queda.
function fillRole(list: Prepared[], amount: number): Record<string, number> {
  const grams: Record<string, number> = {}
  let free = list
  let remaining = amount
  while (free.length > 0) {
    const share = weights(free)
    const raw = free.map((main, i) => ({ main, value: (share[i] * remaining) / roleMacro(main) }))
    const outside = raw.map(({ main, value }) => ({ main, over: value - clamp(value, main.min, main.max) }))
    const balance = outside.reduce((sum, { main, over }) => sum + over * roleMacro(main), 0)
    const pinned = outside.filter(({ over }) => (balance >= 0 ? over > 0 : over < 0))
    if (pinned.length === 0) {
      for (const { main, value } of raw) grams[main.key] = clamp(value, main.min, main.max)
      break
    }
    for (const { main, over } of pinned) {
      grams[main.key] = over > 0 ? main.max : main.min
      remaining -= grams[main.key] * roleMacro(main)
    }
    free = free.filter((main) => !(main.key in grams))
  }
  return grams
}

const contribution = (list: Prepared[], grams: Record<string, number>, macro: keyof Target): number =>
  list.reduce((sum, main) => sum + main[macro] * (grams[main.key] ?? 0), 0)

// Resuelve a la vez los gramos de todas las principales de una comida para un objetivo de proteína e
// hidratos: cada papel cubre lo que no trae el otro, alternando hasta que dejan de moverse. Así lo que un
// papel no puede aportar por su rango no se da por cubierto.
export function solveMains(inputs: MainInput[], target: Target): SolveResult {
  const mains: Prepared[] = inputs.map((main) => ({
    ...main,
    protein: main.food.protein / GRAMS_PER_100G,
    carbs: main.food.carbs / GRAMS_PER_100G,
  }))
  const grams: Record<string, number> = {}
  // Un alimento que no aporta el macro de su papel no se puede escalar: se queda en su mínimo.
  for (const main of mains.filter((candidate) => roleMacro(candidate) <= 0)) grams[main.key] = main.min

  const scalable = (role: MainRole) => mains.filter((main) => main.role === role && roleMacro(main) > 0)
  const roles = [
    { own: scalable('main_protein'), others: mains.filter((main) => main.role === 'main_carb'), macro: 'protein' },
    { own: scalable('main_carb'), others: mains.filter((main) => main.role === 'main_protein'), macro: 'carbs' },
  ] as const
  for (let sweep = 0; sweep < MAX_SWEEPS; sweep += 1) {
    let moved = 0
    for (const { own, others, macro } of roles) {
      const filled = fillRole(own, Math.max(0, target[macro] - contribution(others, grams, macro)))
      for (const main of own) {
        moved = Math.max(moved, Math.abs(filled[main.key] - (grams[main.key] ?? 0)))
        grams[main.key] = filled[main.key]
      }
    }
    if (moved < CONVERGED_G) break
  }

  const achieved = mains.reduce((sum, main) => addMacros(sum, macrosOfGrams(main.food, grams[main.key])), ZERO_MACROS)
  const isSaturated = (role: MainRole) =>
    mains.filter((main) => main.role === role).every((main) => grams[main.key] >= main.max - SATURATION_EPS)

  const hasRole = (role: MainRole) => mains.some((main) => main.role === role)

  return {
    grams,
    achieved,
    unmet: { protein: target.protein - achieved.protein, carbs: target.carbs - achieved.carbs },
    saturated: { protein: isSaturated('main_protein'), carbs: isSaturated('main_carb') },
    absent: { protein: !hasRole('main_protein'), carbs: !hasRole('main_carb') },
  }
}
