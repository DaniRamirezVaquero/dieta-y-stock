import { todayISO } from '@/lib/dates'
import { isShakeMeal, shakeReplaces } from '@/lib/dayPortions'
import type { DayPerson, DayView } from '@/lib/dayView'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { MealAddition } from '@/lib/mealAdditions'
import { hasShakeOn, shakeAdditionOf } from '@/lib/mealAdditionsView'
import { withAutoAway } from '@/lib/mealAutoAway'
import type { MealConfirmation } from '@/lib/mealLogs'
import { hasLog } from '@/lib/pendingMeals'
import { expectedProtein, proteinLow, recalculatedDose } from '@/lib/proteinForecast'
import { shakeChoices, shakeSwitch, type ShakeSwitch } from '@/lib/shakeChoices'
import { shakeMove, type ShakeMove } from '@/lib/shakeMove'
import { belowProteinTarget } from '@/lib/targetTolerance'

// Lo que «Hoy» ofrece hacer con el batido de una persona en un día (issue 477: lo mismo para el MCP).

// ¿Se puede añadir un batido a esta comida? Solo a media mañana o a la merienda (fase 46), con el batido activado, sin
// otro ya hoy y con la comida aún por hacer en casa.
export function canAddShake(view: DayView, person: DayPerson, meal: MealType, confirmations: MealConfirmation[], date: string): boolean {
  const { profile } = person
  const entry = person.menu.find((item) => item.meal === meal)
  if (!isShakeMeal(meal) || !profile?.shakeEnabled || !profile.shakeFoodId || !entry || entry.isFree || entry.option === null) return false
  const pending = !person.awayMeals.includes(meal) && !hasLog(confirmations, date, meal, person.member.userId)
  const hasMeals = person.portions?.meals[meal] !== undefined
  return pending && hasMeals && !hasShakeOn(person, confirmations) && view.catalog.foods.has(profile.shakeFoodId)
}

export type ShakeOffer =
  | { kind: 'add'; meal: MealType; foodId: string; grams: number; replacesMeal: boolean }
  | { kind: 'dose'; meal: MealType; foodId: string; grams: number; replacesMeal: boolean; additionId: string | null }
  | { kind: 'remove'; meal: MealType; additionId: string }
  | { kind: 'move'; move: ShakeMove }
  | { kind: 'switch'; choice: ShakeSwitch; additionId: string | null }

// Las mismas condiciones que los botones de «Hoy»: el aviso de proteína, «+ Batido», «Recalcular», «⋯» y «Mover».
export function shakeOffers(view: DayView, userId: string, date: string, now: Date): ShakeOffer[] {
  const person = view.people.find((item) => item.member.userId === userId)
  if (!person?.profile || person.status.status !== 'ready') return []
  const confirmations = withAutoAway(view, date, now)
  const today = todayISO(now)
  const offers: ShakeOffer[] = []
  const addition: MealAddition | null = shakeAdditionOf(person)
  const open = (meal: MealType) => !hasLog(confirmations, date, meal, userId)

  const low = date >= today ? proteinLow(view, confirmations, date, now, userId) : null
  if (low?.dose) {
    const { meal, dose, swap, upgrade } = low
    if (upgrade) {
      // Subir conserva el modo del batido puesto.
      const replacesMeal = shakeReplaces(person.profile, meal, addition)
      offers.push({ kind: 'dose', meal, foodId: dose.foodId, grams: dose.grams, replacesMeal, additionId: addition?.id ?? null })
    } else {
      offers.push({ kind: 'add', meal, foodId: dose.foodId, grams: dose.grams, replacesMeal: false })
      if (swap) offers.push({ kind: 'add', meal, foodId: swap.foodId, grams: swap.grams, replacesMeal: true })
    }
  }

  const expected = expectedProtein(view, confirmations, date, userId)
  if (expected !== null && belowProteinTarget(expected, person.status.target.proteinG)) {
    for (const meal of MEAL_ORDER) {
      if (offers.some((offer) => offer.kind === 'add' && offer.meal === meal)) continue
      if (!canAddShake(view, person, meal, confirmations, date)) continue
      const choices = shakeChoices(view, person, meal, confirmations, date)
      if (!choices) continue
      offers.push({ kind: 'add', meal, foodId: choices.add.foodId, grams: choices.add.grams, replacesMeal: false })
      if (choices.swap) offers.push({ kind: 'add', meal, foodId: choices.swap.foodId, grams: choices.swap.grams, replacesMeal: true })
    }
  }

  if (addition && open(addition.meal)) {
    const recalc = addition.proposed ? recalculatedDose(view, person, confirmations, date, addition) : null
    if (recalc?.grams != null && !offers.some((offer) => offer.kind === 'dose')) {
      const replacesMeal = shakeReplaces(person.profile, addition.meal, addition)
      offers.push({ kind: 'dose', meal: addition.meal, foodId: addition.foodId, grams: recalc.grams, replacesMeal, additionId: addition.id })
    }
    offers.push({ kind: 'remove', meal: addition.meal, additionId: addition.id })
  }

  const move = shakeMove(view, person, confirmations, date, today)
  if (move) offers.push({ kind: 'move', move })

  const meal = addition?.meal ?? person.portions?.shake?.meal
  const choice = meal && open(meal) ? shakeSwitch(view, person, meal, confirmations, date, today) : null
  if (choice) offers.push({ kind: 'switch', choice, additionId: addition?.id ?? null })
  return offers
}
