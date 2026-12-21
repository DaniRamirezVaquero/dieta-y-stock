import { isNoPlanDay, type DayView } from '@/lib/dayView'
import { extraIntakeOn } from '@/lib/extraMeals'
import { dayIntake, plannedMealMacros } from '@/lib/mealIntake'
import type { MealConfirmation } from '@/lib/mealLogs'
import { addMacros, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import { confirmStarted, hasLog } from '@/lib/pendingMeals'

// Lo que cuenta una persona de sus comidas libres ya llegada su hora de confirmar: su parte del objetivo del día,
// «normal». Se deriva al leer (no se escribe nada), salvo que haya un registro. null si ninguna cuenta.
export function freeMealIntake(
  view: Pick<DayView, 'menu' | 'people'>,
  confirmations: MealConfirmation[],
  date: string,
  now: Date,
  userId: string,
): Macros | null {
  const person = view.people.find((item) => item.member.userId === userId)
  // En un día sin plan tampoco se deriva la libre: sin registro no cuenta nada (mejora 104).
  if (!person || isNoPlanDay(person, view.menu)) return null
  const parts = view.menu.flatMap((entry) => {
    if (!entry.isFree || !confirmStarted(date, entry.meal, now, person.mealTimes)) return []
    // Con registro ya lo cuenta dayIntake.
    if (hasLog(confirmations, date, entry.meal, userId)) return []
    const macros = plannedMealMacros(person, entry.meal, view.menu)
    return macros ? [macros] : []
  })
  return parts.length === 0 ? null : parts.reduce(addMacros, ZERO_MACROS)
}

// Todo lo comido por una persona ese día: sus confirmaciones, sus comidas libres y sus puntuales confirmadas (fase 48;
// solo cuentan si la vista las lleva).
export function eatenOn(
  view: Pick<DayView, 'menu' | 'people' | 'extraMeals'>,
  confirmations: MealConfirmation[],
  date: string,
  now: Date,
  userId: string,
): Macros | null {
  const parts = [dayIntake(confirmations, userId), freeMealIntake(view, confirmations, date, now, userId), extraIntakeOn(view.extraMeals, date, userId)].filter(
    (item): item is Macros => item !== null,
  )
  return parts.length === 0 ? null : parts.reduce(addMacros, ZERO_MACROS)
}
