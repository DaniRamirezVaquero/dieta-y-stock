import { describe, expect, it } from 'vitest'
import type { MealConfirmation } from '@/lib/mealLogs'
import { countShakeDays } from './proteinWeek'

const confirmation = (date: string, userId: string, detail: object): MealConfirmation => ({
  date,
  meal: 'lunch',
  missing: [],
  logs: [{ userId, status: 'eaten', awaySize: null, macros: null, detail: detail as never }],
})
const count = (input: Partial<Parameters<typeof countShakeDays>[0]> = {}) =>
  countShakeDays({ confirmations: [], shakeDays: [], userId: 'u', shakeFoodId: 'whey', from: '2026-11-28', to: '2026-12-04', ...input })

describe('countShakeDays', () => {
  it('cuenta una vez el día con batido sacado del stock, planificado o añadido', () => {
    expect(
      count({
        shakeDays: ['2026-12-04'],
        confirmations: [
          confirmation('2026-12-04', 'u', { lines: { 'shake:whey:u': 20 }, added: [] }),
          confirmation('2026-12-03', 'u', { lines: {}, added: [{ userId: 'u', foodId: 'whey', grams: 0 }] }),
          confirmation('2026-12-02', 'other', { lines: { 'shake:whey:other': 30 }, added: [] }),
          confirmation('2026-12-01', 'u', { lines: {}, added: [{ userId: 'u', foodId: 'whey', grams: 10 }] }),
        ],
      }),
    ).toBe(2)
  })

  it('deja fuera lo anterior y posterior a la ventana', () => {
    expect(count({ shakeDays: ['2026-11-27', '2026-12-05'] })).toBe(0)
  })
})
