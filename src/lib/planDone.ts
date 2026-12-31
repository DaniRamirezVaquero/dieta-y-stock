import { addDays } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { ownConfirmation } from '@/lib/mealConfirmationText'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import { CONFIRM_MAX_DAYS_BACK } from '@/lib/pendingMeals'
import type { PlannedMeal } from '@/lib/planResolve'

export type MealNames = { foods: ReadonlyMap<string, string>; dishes: ReadonlyMap<string, { name: string }> }

export type DoneMeal = {
  badge: 'Confirmada' | 'A medias' | 'Sin registrar' | 'Fuera' | null
  // Una línea por persona de la que se sabe algo.
  lines: LoggedLine[]
  // Lo que abre «Hoy»; null si ya no se puede apuntar (más de CONFIRM_MAX_DAYS_BACK días).
  action: 'Corregir lo que comimos' | 'Apuntar lo que comimos' | null
}

function otherText(log: MealLog, names: MealNames): string {
  const items = (log.detail?.other ?? []).flatMap((item) => {
    const name = item.kind === 'food' ? names.foods.get(item.foodId) : names.dishes.get(item.dishId)?.name
    return name ? [name.charAt(0).toLowerCase() + name.slice(1)] : []
  })
  const what = items.length > 0 ? items.join(', ') : log.estimate?.text
  return what ? `otra cosa: ${what}` : 'otra cosa'
}

function lineText(log: MealLog | undefined, away: boolean, option: string | null, names: MealNames): string | null {
  if (!log) return away ? 'fuera · no sale del stock' : null
  const own = ownConfirmation(log)
  if (log.status === 'away' && own.kcal === null) return 'fuera · no sale del stock'
  let text = log.status === 'other' ? otherText(log, names) : own.text
  if (option && (log.status === 'eaten' || log.status === 'adjusted')) text = `${text}: ${option}`
  return own.kcal === null ? text : `${text} · ${formatDecimal(own.kcal, 0)} kcal${own.estimated ? ' estimadas' : ''}`
}

export type LoggedLine = { userId: string; text: string }

function logsOf(meal: PlannedMeal, confirmations: MealConfirmation[]): MealLog[] {
  return confirmations.find((item) => item.date === meal.date && item.meal === meal.meal)?.logs ?? []
}

// Lo ya apuntado de una comida que sigue abierta (a medias): quién la saltó, comió, etc.
export function loggedLines(meal: PlannedMeal, userIds: string[], confirmations: MealConfirmation[], names: MealNames): LoggedLine[] {
  const logs = logsOf(meal, confirmations)
  return userIds.flatMap((userId) => {
    const log = logs.find((item) => item.userId === userId)
    const own = meal.personOptions[userId]
    const text = lineText(log, false, own && own.id !== meal.option?.id ? own.name : null, names)
    return text ? [{ userId, text }] : []
  })
}

// Todos los que comen en casa la tienen apuntada (o están fuera), y alguien la ha apuntado.
export function isConfirmedByAll(meal: PlannedMeal, userIds: string[], confirmations: MealConfirmation[]): boolean {
  const logs = logsOf(meal, confirmations)
  return logs.length > 0 && userIds.every((userId) => logs.some((log) => log.userId === userId) || meal.awayUserIds.includes(userId))
}

// Una comida terminada, de solo lectura en «Plan»: toda la de un día que ya pasó, o la que ya está confirmada por
// todos los que comen en casa. null = sigue abierta (se puede elegir y marcar fuera).
export function doneMeal(
  meal: PlannedMeal,
  userIds: string[],
  confirmations: MealConfirmation[],
  today: string,
  names: MealNames,
): DoneMeal | null {
  const logs = logsOf(meal, confirmations)
  const logOf = (userId: string) => logs.find((log) => log.userId === userId)
  const isAway = (userId: string) => meal.awayUserIds.includes(userId)
  const resolved = userIds.every((userId) => logOf(userId) || isAway(userId))
  const past = meal.date < today
  if (!past && !isConfirmedByAll(meal, userIds, confirmations)) return null

  const lines = userIds.flatMap((userId) => {
    const own = meal.personOptions[userId]
    const option = own && own.id !== meal.option?.id ? own.name : null
    const log = logOf(userId)
    const text = lineText(log, isAway(userId), option, names) ?? (logs.length > 0 ? 'sin registrar' : null)
    return text ? [{ userId, text }] : []
  })
  const allAway = logs.length === 0 && userIds.length > 0 && userIds.every(isAway)
  const badge =
    logs.length > 0 ? (resolved ? 'Confirmada' : 'A medias') : allAway ? 'Fuera' : meal.slot.isFree ? null : 'Sin registrar'
  const canOpen = meal.date <= today && meal.date >= addDays(today, -CONFIRM_MAX_DAYS_BACK)
  const action = !canOpen ? null : resolved && (logs.length > 0 || allAway) ? 'Corregir lo que comimos' : 'Apuntar lo que comimos'
  return { badge, lines, action }
}
