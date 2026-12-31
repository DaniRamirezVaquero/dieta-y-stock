import { describe, expect, it, vi } from 'vitest'
import type { DietSummary } from './diets'
import { countMealsMovingToNewDiet, daysWithoutDiet, fetchChosenMeals, movedRange, startDateError } from './dietValidity'

const db = vi.hoisted(() => ({ results: {} as Record<string, { data: unknown; error: unknown }> }))
vi.mock('./supabase', () => ({
  supabase: { from: (table: string) => ({ select: () => ({ eq: () => ({ gte: async () => db.results[table] }) }) }) },
}))

const diet = (id: string, startsOn: string): DietSummary => ({ id, name: id, startsOn, firstMeal: 'breakfast', rotationWeeks: 1, weekShifts: [] })
const A = diet('a', '2026-11-02')
const B = diet('b', '2026-11-16')

describe('startDateError', () => {
  it('rechaza vacía y la fecha de otra dieta, no la propia', () => {
    expect(startDateError('', 'b', [A, B])).toMatch(/fecha/)
    expect(startDateError('2026-11-02', 'b', [A, B])).toMatch(/otra dieta/)
    expect(startDateError('2026-11-16', 'b', [A, B])).toBeNull()
    expect(startDateError('2026-11-20', 'b', [A, B])).toBeNull()
  })
})

describe('daysWithoutDiet', () => {
  it('solo si es la primera dieta y se retrasa', () => {
    expect(daysWithoutDiet(A, '2026-11-05', [A, B])).toEqual({ from: '2026-11-02', to: '2026-11-04' })
    expect(daysWithoutDiet(A, '2026-10-30', [A, B])).toBeNull()
    expect(daysWithoutDiet(B, '2026-11-20', [A, B])).toBeNull()
  })
})

describe('movedRange', () => {
  it('da el tramo que cambia de dieta, en cualquier sentido', () => {
    expect(movedRange('2026-11-16', '2026-11-18')).toEqual({ from: '2026-11-16', to: '2026-11-18' })
    expect(movedRange('2026-11-16', '2026-11-12')).toEqual({ from: '2026-11-12', to: '2026-11-16' })
    expect(movedRange('2026-11-16', '2026-11-16')).toBeNull()
  })
})

describe('countMealsMovingToNewDiet', () => {
  const start = { startsOn: '2026-11-09', firstMeal: 'breakfast' as const }
  const at = (date: string, meal: 'breakfast' | 'lunch' | 'dinner' = 'lunch') => ({ date, meal })

  it('sin elecciones da 0', () => {
    expect(countMealsMovingToNewDiet([], start, '2026-11-01', [A])).toBe(0)
  })

  it('la casa y dos personas en la misma comida cuentan una vez', () => {
    const rows = [at('2026-11-10'), at('2026-11-10'), at('2026-11-10'), at('2026-11-10', 'dinner')]
    expect(countMealsMovingToNewDiet(rows, start, '2026-11-01', [A])).toBe(2)
  })

  it('el primer día solo desde la primera comida, y nada de antes del inicio', () => {
    const rows = [at('2026-11-08', 'dinner'), at('2026-11-09'), at('2026-11-09', 'dinner')]
    expect(countMealsMovingToNewDiet(rows, { ...start, firstMeal: 'dinner' }, '2026-11-01', [A])).toBe(1)
  })

  it('una dieta posterior corta el rango, respetando su primera comida', () => {
    const later = { ...B, firstMeal: 'dinner' as const }
    const rows = [at('2026-11-15'), at('2026-11-16'), at('2026-11-16', 'dinner'), at('2026-11-20')]
    expect(countMealsMovingToNewDiet(rows, start, '2026-11-01', [A, later])).toBe(2)
  })

  it('con inicio pasado no cuenta los días anteriores a hoy', () => {
    expect(countMealsMovingToNewDiet([at('2026-11-10'), at('2026-11-12')], start, '2026-11-12', [A])).toBe(1)
  })
})

describe('fetchChosenMeals', () => {
  const row = { plan_date: '2026-11-10', meal: 'lunch' }

  it('junta las de la casa y las de cada persona', async () => {
    db.results = { plan_choices: { data: [row], error: null }, plan_person_choices: { data: [row], error: null } }
    const { data } = await fetchChosenMeals('h', '2026-11-09')
    expect(data).toEqual([{ date: '2026-11-10', meal: 'lunch' }, { date: '2026-11-10', meal: 'lunch' }])
  })

  it('devuelve el error de la consulta', async () => {
    db.results = { plan_choices: { data: [row], error: null }, plan_person_choices: { data: null, error: { message: 'x' } } }
    expect((await fetchChosenMeals('h', '2026-11-09')).error).not.toBeNull()
  })
})
