import { describe, expect, it } from 'vitest'
import type { MealConfirmation } from '@/lib/mealLogs'
import type { Macros } from '@/lib/nutrition'
import { proteinWeek } from './proteinWeek'

const macros = (protein: number | null): Macros | null => protein === null ? null : { kcal: 0, protein, carbs: 0, fat: 0 }
function confirmation(date: string, protein: number | null, userId = 'u', detail?: object): MealConfirmation {
  return {
    date, meal: 'lunch', missing: [],
    logs: [{ userId, status: 'ate' as never, awaySize: null, macros: macros(protein), ...(detail ? { detail: detail as never } : {}) }],
  }
}
const week = (overrides: Partial<Parameters<typeof proteinWeek>[0]> = {}) =>
  proteinWeek({ confirmations: [], completeDays: [], shakeDays: [], userId: 'u', shakeFoodId: 'whey', today: '2026-12-05', ...overrides })

describe('proteinWeek', () => {
  it('devuelve una semana vacía sin días completos', () => {
    expect(week()).toEqual({ days: 0, averageG: null, shakes: 0 })
  })

  it('promedia la proteína de los días completos de la ventana, sumando varias comidas', () => {
    const confirmations = Array.from({ length: 7 }, (_, index) => {
      const date = `2026-11-${String(28 + index).padStart(2, '0')}`
      return confirmation(date, 130)
    })
    // Fechas explícitas para evitar que las dos fechas excluidas cambien por mes.
    const dates = ['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']
    const logs = dates.flatMap((date) => [confirmation(date, 60), confirmation(date, 70)])
    expect(week({ confirmations: logs, completeDays: dates }).averageG).toBe(130)
    expect(week({ confirmations: confirmations.slice(0, 5), completeDays: dates.slice(0, 5) }).days).toBe(5)
    expect(week({ confirmations: logs, completeDays: dates.slice(0, 5) })).toMatchObject({ days: 5, averageG: 130 })
  })

  it('ignora hoy y fechas anteriores a la ventana', () => {
    expect(week({ confirmations: [confirmation('2026-12-05', 200), confirmation('2026-11-27', 300)], completeDays: ['2026-12-05', '2026-11-27'] })).toEqual({ days: 0, averageG: null, shakes: 0 })
  })

  it('cuenta una vez el día con batido planificado o registrado por líneas o alimento añadido', () => {
    const result = week({
      shakeDays: ['2026-12-04'],
      confirmations: [
        confirmation('2026-12-04', 1, 'u', { lines: { 'shake:whey:u': 20 }, added: [] }),
        confirmation('2026-12-03', 1, 'u', { lines: {}, added: [{ userId: 'u', foodId: 'whey', grams: 0 }] }),
        confirmation('2026-12-02', 1, 'other', { lines: { 'shake:whey:other': 30 }, added: [] }),
        confirmation('2026-12-01', 1, 'u', { lines: {}, added: [{ userId: 'u', foodId: 'whey', grams: 10 }] }),
      ],
    })
    expect(result.shakes).toBe(2)
  })
})
