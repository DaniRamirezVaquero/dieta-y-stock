import { addDays } from '@/lib/dates'
import type { MealConfirmation } from '@/lib/mealLogs'

export const PROTEIN_WEEK_DAYS = 7
export type ProteinWeek = { days: number; averageG: number | null; shakes: number }

export function proteinWeek(input: {
  confirmations: MealConfirmation[]
  completeDays: string[]
  shakeDays: string[]
  userId: string
  shakeFoodId: string | null
  today: string
}): ProteinWeek {
  const firstDay = addDays(input.today, -PROTEIN_WEEK_DAYS)
  const dates = Array.from({ length: PROTEIN_WEEK_DAYS }, (_, index) => addDays(firstDay, index))
  const window = new Set(dates)
  const complete = new Set(input.completeDays.filter((date) => window.has(date)))
  const shakeDays = new Set(input.shakeDays.filter((date) => window.has(date)))
  const sums = new Map<string, number>()
  const loggedShakeDays = new Set<string>()

  for (const confirmation of input.confirmations) {
    if (!window.has(confirmation.date)) continue
    for (const log of confirmation.logs) {
      if (log.userId !== input.userId) continue
      if (complete.has(confirmation.date)) {
        sums.set(confirmation.date, (sums.get(confirmation.date) ?? 0) + (log.macros?.protein ?? 0))
      }
      const lineShake = Object.entries(log.detail?.lines ?? {}).some(
        ([key, grams]) => key.startsWith('shake:') && key.endsWith(`:${input.userId}`) && grams > 0,
      )
      const addedShake = input.shakeFoodId !== null && (log.detail?.added ?? []).some(
        (item) => item.userId === input.userId && item.foodId === input.shakeFoodId && item.grams > 0,
      )
      if (lineShake || addedShake) loggedShakeDays.add(confirmation.date)
    }
  }

  const days = complete.size
  const total = [...sums.values()].reduce((sum, protein) => sum + protein, 0)
  const shakes = dates.filter((date) => shakeDays.has(date) || loggedShakeDays.has(date)).length
  return { days, averageG: days === 0 ? null : total / days, shakes }
}
