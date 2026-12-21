import { describe, expect, it } from 'vitest'
import { estimatedEatenOn, unrecordedCount } from './honestTotals'
import type { MealConfirmation } from './mealLogs'

const macros = { kcal: 400, protein: 20, carbs: 40, fat: 10 }
const view = { menu: [], people: [], extraMeals: [] }
const done = (logs: MealConfirmation['logs']): MealConfirmation => ({ date: '2026-12-21', meal: 'lunch', missing: [], logs })

describe('honestTotals (issue #112)', () => {
  it('fuera por tamaños cuenta como estimado; en casa exacto no', () => {
    const confirmations = [
      done([{ userId: 'u1', status: 'away', awaySize: 'normal', macros }]),
      { ...done([{ userId: 'u1', status: 'eaten', awaySize: null, macros }]), meal: 'dinner' as const },
    ]
    expect(estimatedEatenOn(view, confirmations, '2026-12-21', new Date(), 'u1')?.kcal).toBe(400)
  })

  it('sin estimaciones devuelve null y cuenta las sin registrar por persona', () => {
    const confirmations = [done([{ userId: 'u1', status: 'unrecorded', awaySize: null, macros: null }])]
    expect(estimatedEatenOn(view, confirmations, '2026-12-21', new Date(), 'u1')).toBeNull()
    expect(unrecordedCount(confirmations, 'u1')).toBe(1)
    expect(unrecordedCount(confirmations, 'u2')).toBe(0)
  })
})
