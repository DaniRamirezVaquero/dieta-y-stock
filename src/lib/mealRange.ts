import { addDays, daysBetween, isValidISODate, todayISO } from '@/lib/dates'
import { isNoPlanDay, type DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { intakeFor, plannedMealMacros } from '@/lib/mealIntake'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import { hasLog, needsConfirmation } from '@/lib/pendingMeals'

// Hasta cuántos días caben en un rango (31 × 5 comidas = 155, por debajo del tope de 200 de la RPC).
export const RANGE_MAX_DAYS = 31

// Los estados que no tocan el stock: los únicos que admite resolve_meals.
export type RangeStatus = 'away' | 'skipped' | 'unrecorded'
export type RangeMeal = { date: string; meal: MealType; logs: MealLog[] }
export type RangeSummary = { meals: RangeMeal[]; days: number; already: number }

export type RangeError = 'missing' | 'reversed' | 'too-long' | 'future' | 'past'
export type RangeResult = { dates: string[] } | { error: RangeError }

export const RANGE_ERROR_TEXT: Record<RangeError, string> = {
  missing: 'Elige las dos fechas.',
  reversed: '«Desde» va después de «Hasta».',
  'too-long': `Como mucho ${RANGE_MAX_DAYS} días.`,
  future: 'No puede incluir días futuros.',
  past: 'No puede incluir días pasados.',
}

// Fechas de `from` a `to` (ambas incluidas) o la causa por la que el rango no vale: una fecha vacía o inválida,
// del revés, de más de RANGE_MAX_DAYS o fuera de los límites (`min` y `max` incluidos).
export function rangeDates(from: string, to: string, limit: { max?: string; min?: string } = {}): RangeResult {
  if (!isValidISODate(from) || !isValidISODate(to)) return { error: 'missing' }
  if (from > to) return { error: 'reversed' }
  if (limit.max && to > limit.max) return { error: 'future' }
  if (limit.min && from < limit.min) return { error: 'past' }
  const count = daysBetween(from, to) + 1
  if (count > RANGE_MAX_DAYS) return { error: 'too-long' }
  return { dates: Array.from({ length: count }, (_, index) => addDays(from, index)) }
}

// Lo que se marcaría: de cada día, las comidas que piden confirmación, con un registro por cada persona elegida que
// aún no tiene el suyo (real o automático). Una persona que no está en la casa se ignora. `already` cuenta las
// comidas en las que todas las elegidas ya lo tenían. Un día sin plan no se resuelve en rango (mejora 104): sin
// registro queda vacío, sin efecto.
export function rangeMeals(
  views: Array<{ date: string; view: DayView }>,
  confirmations: MealConfirmation[],
  status: RangeStatus,
  userIds: string[],
): RangeSummary {
  const meals: RangeMeal[] = []
  let already = 0
  for (const { date, view } of views) {
    const people = view.people.filter((person) => userIds.includes(person.member.userId))
    if (people.length === 0) continue
    for (const entry of view.menu) {
      if (!needsConfirmation(entry)) continue
      const missing = people.filter(
        (person) =>
          !isNoPlanDay(person, view.menu) &&
          // En la comida creada por el batido solo falta quien tiene el batido ahí.
          (!entry.shakeCreated || person.portions?.shake?.meal === entry.meal) &&
          !hasLog(confirmations, date, entry.meal, person.member.userId),
      )
      if (missing.length === 0) {
        already += 1
        continue
      }
      const logs = missing.map(
        (person): MealLog => ({
          userId: person.member.userId,
          status,
          awaySize: status === 'away' ? 'normal' : null,
          macros: intakeFor(status, status === 'away' ? 'normal' : null, plannedMealMacros(person, entry.meal, person.menu)),
        }),
      )
      meals.push({ date, meal: entry.meal, logs })
    }
  }
  return { meals, days: new Set(meals.map((meal) => meal.date)).size, already }
}

// ¿Tiene sentido ofrecer «Resolver las comidas pendientes del día»? Solo en un día anterior a hoy con una comida a
// la que le falte alguna de `userIds` (mejora 91): las de hoy se confirman solas o desde su tarjeta, y ofrecer
// resolver el día por una sola comida de hoy solo mete ruido.
export function hasResolvableMeal(
  view: { menu: DayView['menu']; people: DayView['people']; confirmations: MealConfirmation[] },
  date: string,
  now: Date,
  userIds: string[],
): boolean {
  if (date >= todayISO(now)) return false
  const resolvable = view.people.filter(
    (person) => userIds.includes(person.member.userId) && !isNoPlanDay(person, view.menu),
  )
  return view.menu.some(
    (entry) =>
      needsConfirmation(entry) &&
      resolvable.some((person) => !hasLog(view.confirmations, date, entry.meal, person.member.userId)),
  )
}
