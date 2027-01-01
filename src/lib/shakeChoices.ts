import { isShakeMeal, shakeReplaces } from '@/lib/dayPortions'
import { projectedDay } from '@/lib/dayProjection'
import { shakeDoseAt, withShake, type DayPerson, type DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { ShakeMeal } from '@/lib/profiles'
import { shakeAdditionOf, shakeGramsIn, shakeLogged } from '@/lib/mealAdditionsView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { hasLog } from '@/lib/pendingMeals'
import { addShakeDose, SHAKE_COVERED_G, shakeDoses, type ShakeDose } from '@/lib/shakeDose'

// Issue 364: las dos formas de tomar un batido nuevo en una comida. `add` la acompaña; `swap` la sustituye (null si ni
// con el máximo por toma se cubre el día sin ella).
export type ShakeChoices = { add: ShakeDose; swap: ShakeDose | null }

// ¿Puede la persona tomar ahí el batido? Una comida suya de ese día, de la dieta, en casa, no libre y sin registrar.
export function canReceiveShake(person: DayPerson, meal: MealType, confirmations: MealConfirmation[], date: string): boolean {
  const entry = person.menu.find((item) => item.meal === meal)
  return (
    entry !== undefined &&
    !entry.isFree &&
    !entry.shakeCreated &&
    entry.option !== null &&
    !person.awayMeals.includes(meal) &&
    !hasLog(confirmations, date, meal, person.member.userId)
  )
}

// Lo que quedaría sin cubrir del objetivo con la persona tal cual.
function uncovered(view: DayView, person: DayPerson, confirmations: MealConfirmation[], date: string): number {
  return person.status.status === 'ready' ? person.status.target.proteinG - projectedDay(view, person, confirmations, date).protein : 0
}

// El menor batido que, quitando la comida, deja el día cubierto.
function swapDose(view: DayView, person: DayPerson, meal: MealType, confirmations: MealConfirmation[], date: string): ShakeDose | null {
  const { profile } = person
  if (!profile || !isShakeMeal(meal) || !canReceiveShake(person, meal, confirmations, date)) return null
  const food = profile.shakeFoodId ? view.catalog.foods.get(profile.shakeFoodId) : undefined
  for (const dose of shakeDoses(profile, food)) {
    const swapped = withShake(view, person, { meal, foodId: dose.foodId, grams: dose.grams, replacesMeal: true })
    if (uncovered(view, swapped, confirmations, date) < SHAKE_COVERED_G) return dose
  }
  return null
}

export function shakeChoices(
  view: DayView,
  person: DayPerson,
  meal: MealType,
  confirmations: MealConfirmation[],
  date: string,
): ShakeChoices | null {
  const { profile } = person
  if (!profile?.shakeFoodId || person.status.status !== 'ready') return null
  const food = view.catalog.foods.get(profile.shakeFoodId)
  const without = shakeAdditionOf(person) ? withShake(view, person, null) : person
  const add = addShakeDose(profile, food, uncovered(view, without, confirmations, date))
  return add && { add, swap: swapDose(view, person, meal, confirmations, date) }
}

// La dosis del comodín del plan sustituyendo a `meal`; null si ni así queda el día cubierto.
export function planSwapDose(
  view: DayView,
  person: DayPerson,
  meal: ShakeMeal,
  confirmations: MealConfirmation[],
  date: string,
): { foodId: string; grams: number } | null {
  const dose = shakeDoseAt(view, person, meal, true)
  if (!dose) return null
  const swapped = withShake(view, person, { meal, ...dose, replacesMeal: true })
  return uncovered(view, swapped, confirmations, date) < SHAKE_COVERED_G ? dose : null
}

// Hay un comodín del plan debajo (solo o subido a mano): su dosis es la del motor, con su mínimo.
export const hasPlanShake = (person: DayPerson): boolean =>
  shakeAdditionOf(person) ? person.portions?.shakeWithoutAddition != null : person.portions?.shake != null

export type ShakeSwitch = { meal: MealType; foodId: string; grams: number; replacesMeal: boolean }

// Cambiar de idea con el batido ya puesto («⋯»): el otro modo y su dosis. null si no se puede.
export function shakeSwitch(
  view: DayView,
  person: DayPerson,
  meal: MealType,
  confirmations: MealConfirmation[],
  date: string,
  today: string,
): ShakeSwitch | null {
  const { profile } = person
  if (!profile?.shakeEnabled || date < today || !isShakeMeal(meal)) return null
  const addition = shakeAdditionOf(person)
  if (addition && addition.meal !== meal) return null
  const onDate = confirmations.filter((confirmation) => confirmation.date === date)
  if (!shakeGramsIn(person, meal) || shakeLogged(person, onDate) || !canReceiveShake(person, meal, onDate, date)) return null
  const replacesMeal = !shakeReplaces(profile, meal, addition)
  if (hasPlanShake(person)) {
    const dose = replacesMeal ? planSwapDose(view, person, meal, onDate, date) : shakeDoseAt(view, person, meal, false)
    return dose ? { meal, ...dose, replacesMeal } : null
  }
  const choices = shakeChoices(view, person, meal, onDate, date)
  const dose = replacesMeal ? choices?.swap : choices?.add
  return dose ? { meal, foodId: dose.foodId, grams: dose.grams, replacesMeal } : null
}
