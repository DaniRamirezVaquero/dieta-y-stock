import { isShakeMeal, shakeReplaces } from '@/lib/dayPortions'
import { shakeDoseAt, type DayPerson, type DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { MealAddition } from '@/lib/mealAdditions'
import { shakeAdditionOf, shakeGramsIn, shakeLogged, unmarkedShake } from '@/lib/mealAdditionsView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { isConfirmable } from '@/lib/pendingMeals'
import { canReceiveShake, hasPlanShake, planSwapDose, shakeChoices } from '@/lib/shakeChoices'
import type { ShakeMeal } from '@/lib/profiles'

// `grams` y `replacesMeal`: cómo queda en el destino (se conserva el modo, salvo que allí sustituir no cubra);
// `addition` null: lo que se mueve es el batido del plan (el comodín).
export type ShakeMove = { from: ShakeMeal; to: ShakeMeal; grams: number; foodId: string; replacesMeal: boolean; addition: MealAddition | null }

export const moveText = (to: ShakeMeal): string => (to === 'snack' ? 'Mover a la merienda' : 'Mover a media mañana')

// La dosis en el destino con el modo que toque allí.
function doseAt(
  view: DayView,
  person: DayPerson,
  to: ShakeMeal,
  shake: { foodId: string; grams: number },
  replaces: boolean,
  confirmations: MealConfirmation[],
  date: string,
): { foodId: string; grams: number; replacesMeal: boolean } {
  const pick = ({ foodId, grams }: { foodId: string; grams: number }, replacesMeal: boolean) => ({ foodId, grams, replacesMeal })
  if (hasPlanShake(person)) {
    const swapped = replaces ? planSwapDose(view, person, to, confirmations, date) : null
    if (swapped) return pick(swapped, true)
    return pick((replaces ? shakeDoseAt(view, person, to, false) : null) ?? shake, false)
  }
  if (!replaces) return pick(shake, false)
  const choices = shakeChoices(view, person, to, confirmations, date)
  return choices?.swap ? pick(choices.swap, true) : pick(choices?.add ?? shake, false)
}

// Mover el batido de media mañana a la merienda, o al revés, solo ese día (fase 46 B). null si no se puede: día pasado,
// batido ya tomado o destino que no admite. La comida de origen sí puede estar ya apuntada (la automática no apunta el
// batido).
export function shakeMove(view: DayView, person: DayPerson, confirmations: MealConfirmation[], date: string, today: string): ShakeMove | null {
  if (!person.profile?.shakeEnabled || date < today) return null
  const addition = shakeAdditionOf(person)
  const from = addition?.meal ?? person.portions?.shake?.meal
  if (!from || !isShakeMeal(from)) return null
  const shake = shakeGramsIn(person, from)
  const onDate = confirmations.filter((confirmation) => confirmation.date === date)
  if (!shake || shakeLogged(person, onDate)) return null
  const to: ShakeMeal = from === 'snack' ? 'mid_morning' : 'snack'
  if (!canReceiveShake(person, to, onDate, date)) return null
  // Recalcular siempre: la comida que sustituye en el destino no aporta lo mismo que la de origen.
  const replaces = shakeReplaces(person.profile, from, addition)
  return { from, to, ...doseAt(view, person, to, shake, replaces, onDate, date), addition }
}

// El batido sin marcar de esa comida ya apuntada, mientras aún se pueda editar.
export function pendingShake(
  person: DayPerson,
  { meal, confirmations, date, now }: { meal: MealType; confirmations: MealConfirmation[]; date: string; now: Date },
) {
  const shake = unmarkedShake(person, confirmations, date)
  return shake && shake.meal === meal && isConfirmable(date, meal, now, person.mealTimes) ? shake : null
}
