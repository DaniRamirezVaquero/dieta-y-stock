import type { MealConfirmation } from '@/lib/mealLogs'

// Días (de `from` a `to`) en que `userId` tomó batido: lo sacó del stock (`shakeDays`) o quedó en la confirmación.
export function countShakeDays(input: {
  confirmations: MealConfirmation[]
  shakeDays: string[]
  userId: string
  shakeFoodId: string | null
  from: string
  to: string
}): number {
  const inside = (date: string) => date >= input.from && date <= input.to
  const days = new Set(input.shakeDays.filter(inside))
  for (const confirmation of input.confirmations) {
    if (!inside(confirmation.date)) continue
    for (const log of confirmation.logs) {
      if (log.userId !== input.userId) continue
      const lineShake = Object.entries(log.detail?.lines ?? {}).some(
        ([key, grams]) => key.startsWith('shake:') && key.endsWith(`:${input.userId}`) && grams > 0,
      )
      const addedShake = input.shakeFoodId !== null && (log.detail?.added ?? []).some(
        (item) => item.userId === input.userId && item.foodId === input.shakeFoodId && item.grams > 0,
      )
      if (lineShake || addedShake) days.add(confirmation.date)
    }
  }
  return days.size
}
