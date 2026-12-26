import { describe, expect, it } from 'vitest'
import type { MealLog } from '@/lib/mealLogs'
import type { PlannedMeal } from '@/lib/planResolve'
import { doneMeal } from './planDone'

const NAMES = { foods: new Map([['f1', 'Atún']]), dishes: new Map() }
const meal = (date: string, awayUserIds: string[] = []) =>
  ({ date, meal: 'lunch', slot: { isFree: false }, option: { id: 'o1', name: 'Arroz' }, personOptions: {}, awayUserIds }) as unknown as PlannedMeal
const log = (userId: string, rest: Partial<MealLog> = {}): MealLog => ({ userId, status: 'eaten', awaySize: null, macros: null, ...rest })
const confirmed = (date: string, logs: MealLog[]) => [{ date, meal: 'lunch' as const, missing: [], logs }]

describe('doneMeal', () => {
  it('hoy sin confirmar o a medias sigue abierta', () => {
    expect(doneMeal(meal('2026-11-10'), ['u1', 'u2'], [], '2026-11-10', NAMES)).toBeNull()
    expect(doneMeal(meal('2026-11-10'), ['u1', 'u2'], confirmed('2026-11-10', [log('u1')]), '2026-11-10', NAMES)).toBeNull()
  })

  it('nombra lo comido en vez del plan y lo de quien estaba fuera', () => {
    const other = log('u1', {
      status: 'other',
      macros: { kcal: 480, protein: 1, carbs: 1, fat: 1 },
      detail: { v: 1, mains: {}, lines: {}, other: [{ key: 'k', kind: 'food', foodId: 'f1', grams: 80 }], added: [], finished: [], byEye: [] },
    })
    const done = doneMeal(meal('2026-11-09', ['u2']), ['u1', 'u2'], confirmed('2026-11-09', [other]), '2026-11-10', NAMES)
    expect(done).toEqual({
      badge: 'Confirmada',
      lines: [
        { userId: 'u1', text: 'otra cosa: atún · 480 kcal' },
        { userId: 'u2', text: 'fuera · no sale del stock' },
      ],
      action: 'Corregir lo que comimos',
    })
  })

  it('un día de hace más de una semana ya no se puede apuntar', () => {
    expect(doneMeal(meal('2026-11-01'), ['u1'], [], '2026-11-10', NAMES)).toEqual({ badge: 'Sin registrar', lines: [], action: null })
  })

  it('en el futuro, con todos fuera, no está terminada', () => {
    expect(doneMeal(meal('2026-11-12', ['u1']), ['u1'], [], '2026-11-10', NAMES)).toBeNull()
  })
})
