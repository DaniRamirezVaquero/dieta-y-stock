import { isShakeMeal } from '@/lib/dayPortions'
import { shakeDoseAt, type DayPerson, type DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { MealAddition } from '@/lib/mealAdditions'
import { shakeAdditionOf, shakeGramsIn, shakeLogged, unmarkedShake } from '@/lib/mealAdditionsView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { hasLog, isConfirmable } from '@/lib/pendingMeals'
import type { ShakeMeal } from '@/lib/profiles'

// `grams`: la dosis en el destino (recalculada si el batido sustituye a la comida); `addition` null: lo que se mueve es
// el batido del plan (el comodín).
export type ShakeMove = { from: ShakeMeal; to: ShakeMeal; grams: number; foodId: string; addition: MealAddition | null }

export const moveText = (to: ShakeMeal): string => (to === 'snack' ? 'Mover a la merienda' : 'Mover a media mañana')

// ¿La persona puede tomar ahí el batido? Una comida suya de ese día, en casa, no libre y aún sin registrar.
function canReceive(person: DayPerson, meal: MealType, confirmations: MealConfirmation[], date: string): boolean {
  const entry = person.menu.find((item) => item.meal === meal)
  return (
    entry !== undefined &&
    !entry.isFree &&
    entry.option !== null &&
    !person.awayMeals.includes(meal) &&
    !hasLog(confirmations, date, meal, person.member.userId)
  )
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
  if (!canReceive(person, to, onDate, date)) return null
  // Recalcular siempre: la comida que sustituye en el destino no aporta lo mismo que la de origen.
  return { from, to, ...(shakeDoseAt(view, person, to) ?? shake), addition }
}

// El batido sin marcar de esa comida ya apuntada, mientras aún se pueda editar.
export function pendingShake(
  person: DayPerson,
  { meal, confirmations, date, now }: { meal: MealType; confirmations: MealConfirmation[]; date: string; now: Date },
) {
  const shake = unmarkedShake(person, confirmations, date)
  return shake && shake.meal === meal && isConfirmable(date, meal, now, person.mealTimes) ? shake : null
}
