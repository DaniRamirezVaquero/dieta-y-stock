import { SHORTFALL_SHOW_G, shakeReplaces } from '@/lib/dayPortions'
import { projectedDay } from '@/lib/dayProjection'
import { isNoPlanDay, withShake, type DayPerson, type DayView } from '@/lib/dayView'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { eatenOn } from '@/lib/freeMealIntake'
import { shakeAdditionOf, shakeGramsIn, shakeLogged, unmarkedShake } from '@/lib/mealAdditionsView'
import type { MealAddition } from '@/lib/mealAdditions'
import type { MealConfirmation } from '@/lib/mealLogs'
import { todayISO } from '@/lib/dates'
import { macrosOfGrams, ZERO_MACROS } from '@/lib/nutrition'
import { hasLog } from '@/lib/pendingMeals'
import { proteinSuggestions } from '@/lib/proteinSuggestions'
import { belowProteinTarget } from '@/lib/targetTolerance'
import { hasPlanShake, shakeChoices } from '@/lib/shakeChoices'
import { addShakeDose, SHAKE_NEEDED_G, shakeDoseFor, type ShakeDose } from '@/lib/shakeDose'

export type ProteinForecast = { eatenG: number; pendingG: number; forecastG: number; pending: MealType[] }
export type ProteinLow = {
  userId: string
  forecastG: number
  targetG: number
  // Comida donde se propone el batido.
  meal: MealType
  // Dosis TOTAL del batido propuesto; null si no se propone batido (falta muy poco, o el del plan ya está en el máximo
  // o ya pasó).
  dose: ShakeDose | null
  // Issue 364: el batido que sustituiría a la comida, si llega a cubrir el día. `dose` es entonces el que la acompaña.
  swap?: ShakeDose | null
  // true = sube el batido que ya llevaba el plan (el comodín o uno añadido) en lugar de poner uno nuevo.
  upgrade: boolean
  // Lo que falta aun con esa dosis (≥ 0).
  missingAfterShakeG: number
  // Proteína que añade esa dosis a la previsión (al subir, solo la diferencia); 0 sin batido.
  addedG: number
}

// Una comida que la persona aún tiene por hacer en casa: con opción (no libre), sin estar fuera y sin registro.
const isPending = (person: DayPerson, meal: MealType, confirmations: MealConfirmation[], date: string): boolean => {
  const entry = person.menu.find((item) => item.meal === meal)
  return (
    entry !== undefined &&
    !entry.isFree &&
    entry.option !== null &&
    !person.awayMeals.includes(meal) &&
    !hasLog(confirmations, date, meal, person.member.userId)
  )
}

// La proteína con la que acabará el día si se come lo que queda, la misma cifra que dibuja la barra (cuenta las libres y
// las de fuera aunque no hayan llegado); vale también sin nada comido. null sin objetivo.
export function expectedProtein(view: DayView, confirmations: MealConfirmation[], date: string, userId: string): number | null {
  const person = view.people.find((item) => item.member.userId === userId)
  if (!person || person.status.status !== 'ready') return null
  return projectedDay(view, person, confirmations, date).protein
}

// Lo comido (`eatenOn`: registros y libres ya contadas) más lo que queda, y las comidas que aún hay que hacer en casa.
// null sin objetivo, sin nada comido todavía hoy (el aviso no salta a ciegas; en un día futuro vale el plan entero) o sin nada por hacer.
export function proteinForecast(
  view: DayView,
  confirmations: MealConfirmation[],
  date: string,
  now: Date,
  userId: string,
): ProteinForecast | null {
  const person = view.people.find((item) => item.member.userId === userId)
  const forecastG = expectedProtein(view, confirmations, date, userId)
  // En un día sin plan no se avisa de proteína baja: no hay plan que corregir (mejora 104).
  if (!person || forecastG === null || isNoPlanDay(person, view.menu)) return null
  // Un día futuro (mejora 82) no tiene nada comido: la previsión es el plan entero.
  const eaten = date > todayISO(now) ? ZERO_MACROS : eatenOn(view, confirmations, date, now, userId)
  const pending = MEAL_ORDER.filter((meal) => isPending(person, meal, confirmations, date))
  if (!eaten || (pending.length === 0 && !unmarkedShake(person, confirmations, date))) return null
  return { eatenG: eaten.protein, pendingG: forecastG - eaten.protein, forecastG, pending }
}

// Sin batido que proponer, el aviso solo vale si falta algo apreciable y hay algo concreto que añadir de lo que hay en
// casa.
function withoutShake(
  view: DayView,
  person: DayPerson,
  confirmations: MealConfirmation[],
  date: string,
  low: Omit<ProteinLow, 'dose' | 'upgrade' | 'missingAfterShakeG' | 'addedG'>,
  missing: number,
): ProteinLow | null {
  if (missing < SHORTFALL_SHOW_G) return null
  const help = proteinSuggestions(view, person, confirmations, date, missing)
  if (help.kind !== 'ok' || help.suggestions.length === 0) return null
  // El aviso sale en la comida de la primera sugerencia, que es donde se puede apuntar.
  return { ...low, meal: help.suggestions[0].meal, dose: null, upgrade: false, missingAfterShakeG: missing, addedG: 0 }
}

// Aviso de hoy y de los días futuros (fase 36 C, mejora 82) y único disparador de ayuda con la proteína: la previsión no llega al objetivo. Propone
// el batido (nuevo o subiendo el del plan) y, si no lo hay o ya se tomó hoy, alimentos de casa.
export function proteinLow(
  view: DayView,
  confirmations: MealConfirmation[],
  date: string,
  now: Date,
  userId: string,
): ProteinLow | null {
  const person = view.people.find((item) => item.member.userId === userId)
  const forecast = proteinForecast(view, confirmations, date, now, userId)
  if (!person || !forecast || person.status.status !== 'ready' || !person.profile) return null
  const { profile } = person
  const targetG = person.status.target.proteinG
  const food = profile.shakeFoodId ? view.catalog.foods.get(profile.shakeFoodId) : undefined
  if (!belowProteinTarget(forecast.forecastG, targetG)) return null

  const missing = targetG - forecast.forecastG
  const base = { userId, forecastG: forecast.forecastG, targetG }
  // Sin batido que proponer (no lo usa, o ya lo tomó hoy) se ofrecen alimentos de casa, en la primera comida donde caen.
  if (!profile.shakeEnabled || !food || shakeLogged(person, confirmations)) {
    const meal = forecast.pending[0]
    return meal ? withoutShake(view, person, confirmations, date, { ...base, meal }, missing) : null
  }
  // El batido que ya lleva el día: el añadido manda sobre el comodín.
  const assignedMeal = shakeAdditionOf(person)?.meal ?? person.portions?.shake?.meal ?? null
  // Si esa comida se saltó, el batido no se tomó: vuelve a estar por proponer, en la siguiente comida pendiente (bug 67).
  const skipped =
    assignedMeal !== null &&
    confirmations.some(
      (confirmation) =>
        confirmation.date === date &&
        confirmation.meal === assignedMeal &&
        confirmation.logs.some((log) => log.userId === userId && log.status === 'skipped'),
    )
  const currentMeal = skipped ? null : assignedMeal
  if (currentMeal === null) {
    const after = forecast.pending.filter((meal) => MEAL_ORDER.indexOf(meal) > MEAL_ORDER.indexOf(profile.shakeMeal))
    const meal = skipped ? forecast.pending[0] : forecast.pending.includes(profile.shakeMeal) ? profile.shakeMeal : after[0]
    if (!meal) return null
    if (Math.round(missing) < SHAKE_NEEDED_G) return withoutShake(view, person, confirmations, date, { ...base, meal }, missing)
    const choices = shakeChoices(view, person, meal, confirmations, date)
    if (!choices) return null
    const { add: dose, swap } = choices
    return { ...base, meal, dose, swap, upgrade: false, missingAfterShakeG: Math.max(0, missing - dose.protein), addedG: dose.protein }
  }

  // Con batido en el plan solo se sube, y solo mientras su comida siga pendiente.
  const currentG = shakeGramsIn(person, currentMeal)?.grams ?? 0
  const currentProtein = macrosOfGrams(food, currentG).protein
  const stillPending = forecast.pending.includes(currentMeal)
  const raised = stillPending ? shakeDoseFor(profile, food, currentProtein + missing) : null
  const dose = raised && raised.grams > currentG ? raised : null
  const meal = stillPending ? currentMeal : forecast.pending[0]
  // Solo queda el batido sin marcar: no hay comida donde proponer nada más.
  if (!meal) return null
  if (!dose) return withoutShake(view, person, confirmations, date, { ...base, meal }, missing)
  const addedG = dose.protein - currentProtein
  return { ...base, meal, dose, upgrade: true, missingAfterShakeG: Math.max(0, missing - addedG), addedG }
}

// Mejora 81: lo que faltaría de proteína si se quitara el batido añadido (el motor pondría su comodín, si lo hay, y
// vuelve la comida que sustituyera). null sin objetivo, 0 si seguiría llegando.
export function missingWithoutAddedShake(view: DayView, person: DayPerson, confirmations: MealConfirmation[], date: string): number | null {
  if (person.status.status !== 'ready') return null
  const after = projectedDay(view, withShake(view, person, null), confirmations, date).protein
  return Math.max(0, person.status.target.proteinG - after)
}

// Mejora 80: la dosis que la propuesta daría ahora para un batido añadido desde ella (total, no lo que falta por encima),
// en su mismo modo. null si la dosis ya es la que toca (o no hay objetivo, comida ni alimento); `grams: null` si ya no
// hace falta batido.
export function recalculatedDose(
  view: DayView,
  person: DayPerson,
  confirmations: MealConfirmation[],
  date: string,
  addition: Pick<MealAddition, 'meal' | 'foodId' | 'grams' | 'replacesMeal'>,
): { grams: number | null } | null {
  const { profile } = person
  if (!profile || person.status.status !== 'ready') return null
  const expected = expectedProtein(view, confirmations, date, person.member.userId)
  const food = view.catalog.foods.get(addition.foodId)
  if (expected === null || !food) return null
  const plan = hasPlanShake(person)
  if (!plan && shakeReplaces(profile, addition.meal, addition)) {
    const swap = shakeChoices(view, person, addition.meal, confirmations, date)?.swap
    return swap && swap.grams !== addition.grams ? { grams: swap.grams } : null
  }
  const needed = person.status.target.proteinG - (expected - macrosOfGrams(food, addition.grams).protein)
  if (Math.round(needed) < SHAKE_NEEDED_G) return { grams: null }
  const dose = plan ? shakeDoseFor(profile, food, needed) : addShakeDose(profile, food, needed)
  return dose && dose.grams !== addition.grams ? { grams: dose.grams } : null
}
