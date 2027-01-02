import type { MenuEntry } from '@/lib/dayMenu'
import { mealWeight, targetMacros, type Catalog, type MealPortion } from '@/lib/dayPortions'
import type { DayPerson } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { AwaySize, MealConfirmation, MealStatus } from '@/lib/mealLogs'
import { addMacros, asInDish, macrosOfGrams, scaleMacros, ZERO_MACROS, type Macros } from '@/lib/nutrition'

// Cuánto cuenta una comida hecha fuera de casa según lo que se estime (PRD).
export const AWAY_FACTOR: Record<AwaySize, number> = { light: 0.75, normal: 1, heavy: 1.5 }

// La comida creada por el batido no es parte del plan: no pesa en la parte del objetivo de una comida fuera.
const hasContent = (entry: MenuEntry) => !entry.shakeCreated && (entry.isFree || entry.option !== null)

// Lo planificado de esa persona en esa comida: sus cantidades (con el batido y lo añadido a mano) o, si la hace fuera en el plan,
// su parte del objetivo del día. Sin objetivo (perfil o medida sin completar) no se sabe: null.
export function plannedMealMacros(person: DayPerson, meal: MealType, menu: MenuEntry[]): Macros | null {
  const portion = person.portions?.meals[meal]
  if (portion) return addMacros(portion.macros, person.addedMacros[meal] ?? ZERO_MACROS)
  if (person.status.status !== 'ready' || !person.profile) return null
  const entries = menu.filter(hasContent)
  if (!entries.some((entry) => entry.meal === meal)) return null
  const lunchShare = person.profile.lunchSharePct
  const total = entries.reduce((sum, entry) => sum + mealWeight(entry.meal, lunchShare), 0)
  return scaleMacros(targetMacros(person.status.target), mealWeight(meal, lunchShare) / total)
}

// Lo que admite meal_logs en cada campo: restar una principal entera puede dejar un resto negativo diminuto, y una
// cifra disparatada se pasaría del tope.
const MAX_LOGGED = 20000
const inRange = (value: number) => Math.min(MAX_LOGGED, Math.max(0, value))
const loggable = (macros: Macros): Macros => ({
  kcal: inRange(macros.kcal),
  protein: inRange(macros.protein),
  carbs: inRange(macros.carbs),
  fat: inRange(macros.fat),
})

// Algo fuera de las principales que cambia lo comido: un fijo o batido quitado (eaten 0), o un alimento añadido
// (planned 0). Gramos planificados y comidos de ese alimento.
// `dishShare`: parte de esos gramos que iba en un plato (dishShare de dayPortions), para restar lo mismo que se sumó.
export type MealExtra = { foodId: string; planned: number; eaten: number; dishShare?: number }

// Lo que de verdad comió: lo planificado (con su parte de lo fijo y el batido), cambiando cada principal corregida
// (ingrediente → gramos comidos) por su cantidad real. Sin objetivo: null.
export function actualMealMacros(
  portion: MealPortion | undefined,
  grams: Map<string, number>,
  catalog: Catalog,
  extras: MealExtra[] = [],
): Macros | null {
  if (!portion) return null
  const corrected = portion.mains.reduce((sum, main) => {
    const eaten = grams.get(main.ingredientId)
    const food = catalog.foods.get(main.foodId)
    return eaten === undefined || !food || main.countsKcal === false ? sum : addMacros(sum, macrosOfGrams(main.loose ? food : asInDish(food), eaten - main.grams))
  }, portion.macros)
  const total = extras.reduce((sum, extra) => {
    const food = catalog.foods.get(extra.foodId)
    return food ? addMacros(sum, macrosOfGrams(asInDish(food, extra.dishShare ?? 0), extra.eaten - extra.planned)) : sum
  }, corrected)
  return loggable(total)
}

// Lo que se apunta como comido: lo planificado, escalado si estaba fuera, y nada si se la saltó (aunque no haya objetivo).
// «other» no pasa por aquí: lo que se comió en lugar del plan lo calcula `otherIntake` (mealOther.ts).
export function intakeFor(status: MealStatus, awaySize: AwaySize | null, planned: Macros | null): Macros | null {
  if (status === 'unrecorded') return null
  if (status === 'skipped') return ZERO_MACROS
  if (planned === null) return null
  if (status === 'away' || status === 'free') return scaleMacros(planned, AWAY_FACTOR[awaySize ?? 'normal'])
  return planned
}

// ¿Ese estado es de alguien que comió en casa (y por tanto gastó stock)? Fuera, libre, saltada y sin registrar, no.
export const ateAtHome = (status: MealStatus): boolean => status === 'eaten' || status === 'adjusted' || status === 'other'

// Suma de lo comido por una persona en las confirmaciones dadas; null si ninguna apunta macros.
export function dayIntake(confirmations: MealConfirmation[], userId: string): Macros | null {
  const all = confirmations.flatMap((confirmation) =>
    confirmation.logs.flatMap((log) => (log.userId === userId && log.macros ? [log.macros] : [])),
  )
  return all.length === 0 ? null : all.reduce(addMacros, ZERO_MACROS)
}
